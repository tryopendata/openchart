import type {
  GeoInset,
  GeoMapPointMark,
  GeoMapPointsLayer,
  GeoMapSpec,
} from '@opendata-ai/openchart-core';
import { geoContains, geoPath } from 'd3-geo';
import atlas from 'us-atlas/states-10m.json';
import { expect, it } from 'vitest';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { compileGeoMap } from '../compile-geo-map';
import { captureGeoLabelGeometry } from '../label-geometry';
import { featureAnchor, matchPointRowsToFeatures } from '../point-anchors';
import { createProjection } from '../projections';
import { decodeGeoViewSource } from '../view-geometry';
import { EUROPE_TOPO, regionTopology } from './fixtures/region-topologies';

const OPTIONS = { width: 800, height: 600 };
const key = { field: 'id', type: 'nominal' } as const;
const coords = {
  longitude: { field: 'x', type: 'quantitative' },
  latitude: { field: 'y', type: 'quantitative' },
} as const;
const size: GeoMapPointsLayer['size'] = {
  field: 'cases',
  type: 'quantitative',
  scale: { domain: [0, 100], range: [3, 9] },
};

function pointSpec(
  data: GeoMapPointsLayer['data'],
  geo: Partial<GeoMapSpec['geo']> = {},
  channels: Omit<GeoMapPointsLayer, 'data'> = {},
): GeoMapSpec {
  return {
    type: 'map',
    geo: { features: EUROPE_TOPO, projection: 'mercator', ...geo },
    data: [],
    encoding: {},
    legend: { show: false },
    points: { data, key, feature: key, ...channels },
  };
}

const pointKeys = (marks: GeoMapPointMark[]) => marks.map(({ key }) => key).sort();
const centers = (marks: GeoMapPointMark[]) =>
  marks.map(({ key, cx, cy }) => [key, { x: cx, y: cy }]);
const stateRegions = decodeGeoViewSource(atlas).collection;
const europe = decodeGeoViewSource(EUROPE_TOPO).collection;

it('draws a sized circle at each named state’s canonical anchor inside its bounds', () => {
  const data = [
    { id: '06', cases: 25 },
    { id: '15', cases: 100 },
    { id: '48', cases: 0 },
  ];
  const spec = pointSpec(data, { features: atlas, projection: 'albersUsa' }, { size });
  const layout = compileGeoMap(spec, OPTIONS);
  const { width, height } = layout.mapSize;
  const projection = createProjection('albersUsa', width, height, stateRegions, 9);

  expect(layout.pointMarks.map(({ type, key, r }) => [type, key, r])).toEqual([
    ['map-point', '15', 9],
    ['map-point', '06', 6],
    ['map-point', '48', 3],
  ]);
  for (const mark of layout.pointMarks) {
    const feature = stateRegions.features.find(({ id }) => id === mark.key);
    const region = layout.features.find(({ id }) => id === mark.key);
    if (!feature || !region) throw new Error(`Missing test region ${mark.key}`);
    const { bounds } = region;
    expect({ x: mark.cx, y: mark.cy }).toEqual(
      captureGeoLabelGeometry(mark.key, feature, projection).canonicalAnchor,
    );
    expect(mark.cx).toBeGreaterThan(bounds.x);
    expect(mark.cx).toBeLessThan(bounds.x + bounds.width);
    expect(mark.cy).toBeGreaterThan(bounds.y);
    expect(mark.cy).toBeLessThan(bounds.y + bounds.height);
  }
});

it('places the Hawaii anchor inside its largest projected island', () => {
  const hawaii = stateRegions.features.find(({ id }) => id === '15');
  if (hawaii?.geometry.type !== 'MultiPolygon') throw new Error('Expected a multi-part Hawaii');
  const projection = createProjection('albersUsa', 760, 512, stateRegions, 9);
  const path = geoPath(projection);
  const [largest] = hawaii.geometry.coordinates
    .map((coordinates) => ({ type: 'Polygon' as const, coordinates }))
    .sort((a, b) => path.area(b) - path.area(a));

  const anchor = featureAnchor(hawaii, projection);
  expect(anchor).toEqual(captureGeoLabelGeometry('15', hawaii, projection).canonicalAnchor);
  const lonLat = anchor && projection.invert?.([anchor.x, anchor.y]);
  expect(lonLat && geoContains(largest, lonLat)).toBe(true);
});

it('places points by a named feature property and falls back to the feature id', () => {
  const features = {
    ...europe,
    features: europe.features.map((f) => (f.id === 'DE' ? { ...f, properties: {} } : f)),
  };
  const data = [
    { id: 'first', region: 'france' },
    { id: 'second', region: 'DE' },
  ];
  const spec = pointSpec(
    data,
    { features, idField: 'name' },
    { feature: { ...key, field: 'region' } },
  );
  const layout = compileGeoMap(spec, OPTIONS);
  const { width, height } = layout.mapSize;
  const projection = createProjection('mercator', width, height, features, 20);
  expect(centers(layout.pointMarks)).toEqual([
    ['first', captureGeoLabelGeometry('FR', features.features[0], projection).canonicalAnchor],
    ['second', captureGeoLabelGeometry('DE', features.features[1], projection).canonicalAnchor],
  ]);
});

it('matches exact ids before looking for a unique case-insensitive match', () => {
  const features = ['FR', 'fr', 'DE', 15].map((id) => ({ id, properties: {} }));
  const rows = ['FR', 'fR', 'de', 'de', '15'].map((id) => ({ id }));
  const matches = matchPointRowsToFeatures(rows, 'id', features, 'id');

  expect(matches.features.map((feature) => feature?.id)).toEqual(['FR', undefined, 'DE', 'DE', 15]);
});

it('warns once with a sample and all unmatched keys and draws only the matching point', () => {
  const keys = ['AA', 'BB', 'CC', 'DD', 'EE', 'FF'];
  const layout = compileGeoMap(pointSpec([{ id: 'FR' }, ...keys.map((id) => ({ id }))]), OPTIONS);
  expect(pointKeys(layout.pointMarks)).toEqual(['FR']);
  expect(layout.warnings.filter(({ code }) => code === 'UNMATCHED_POINT_KEYS')).toEqual([
    {
      code: 'UNMATCHED_POINT_KEYS',
      message: expect.stringMatching(/^(?!.*\bFF\b).*\b6\b.*AA, BB, CC, DD, EE/),
      context: { keys },
    },
  ]);
});

it('skips null, missing and non-scalar feature values without unmatched warnings', () => {
  const layout = compileGeoMap(
    pointSpec([{ id: 'FR' }, { id: null }, {}, { id: ['FR'] }]),
    OPTIONS,
  );
  expect(pointKeys(layout.pointMarks)).toEqual(['FR']);
  expect(layout.warnings.map(({ code }) => code)).toEqual([]);
});

it('uses the same radii and fills for feature and coordinate points', () => {
  const data = [
    { id: 'FR', cases: 25, x: 2, y: 47 },
    { id: 'DE', cases: 100, x: 10, y: 51 },
  ];
  const color: GeoMapPointsLayer['color'] = {
    field: 'id',
    type: 'nominal',
    scale: { domain: ['FR', 'DE'], range: ['#125d92', '#177044'] },
  };
  const spec = pointSpec(
    data.map(({ id, cases }) => ({ id, cases })),
    {},
    { size, color },
  );
  const coordinate = compileGeoMap(
    { ...spec, points: { ...coords, data, key, size, color } },
    OPTIONS,
  );
  const paint = (marks: GeoMapPointMark[]) => marks.map(({ key, r, fill }) => ({ key, r, fill }));
  expect(paint(coordinate.pointMarks)).toEqual([
    { key: 'DE', r: 9, fill: '#177044' },
    { key: 'FR', r: 6, fill: '#125d92' },
  ]);
  expect(paint(compileGeoMap(spec, OPTIONS).pointMarks)).toEqual(paint(coordinate.pointMarks));
});

const inset: GeoInset = {
  id: 'detail',
  label: 'Germany',
  featureIds: ['DE'],
  placement: 'bottom-right',
  width: 150,
  projection: 'equalEarth',
};

it.each([
  undefined,
  false,
])('places points with their feature when removeFromMain is %s', (removeFromMain) => {
  const layout = compileGeoMap(
    pointSpec([{ id: 'FR' }, { id: 'DE' }], { insets: [{ ...inset, removeFromMain }] }),
    OPTIONS,
  );
  const rootIds = removeFromMain === false ? ['DE', 'FR'] : ['FR'];
  expect(pointKeys(layout.pointMarks)).toEqual(rootIds);
  expect(
    layout.views?.map(({ viewId, features, pointMarks }) => [
      viewId,
      features.map(({ id }) => id).sort(),
      pointKeys(pointMarks),
    ]),
  ).toEqual([
    ['root', [...rootIds, 'PL'], rootIds],
    ['detail', ['DE'], ['DE']],
  ]);
  const view = layout.views?.find(({ viewId }) => viewId === 'detail');
  const feature = europe.features.find(({ id }) => id === 'DE');
  if (!view || !feature) throw new Error('Missing Germany inset or its test region');
  const { width, height } = view.mapSize;
  const projection = createProjection('equalEarth', width, height, feature, 20);
  expect(centers(view.pointMarks)).toEqual([
    ['DE', captureGeoLabelGeometry('DE', feature, projection).canonicalAnchor],
  ]);
});

it('drops Puerto Rico points outside the Albers USA projection and names feature 72', () => {
  const layout = compileGeoMap(
    pointSpec([{ id: '72' }, { id: '06' }], { features: atlas, projection: 'albersUsa' }),
    OPTIONS,
  );
  expect(pointKeys(layout.pointMarks)).toEqual(['06']);
  expect(layout.warnings.filter(({ code }) => code === 'POINT_NULL_PROJECTION')).toEqual([
    {
      code: 'POINT_NULL_PROJECTION',
      message: expect.stringMatching(/\b72\b/),
      context: { count: 1, samples: ['72'] },
    },
  ]);
});

const planar = regionTopology([
  { id: 'a', name: 'A', west: 1000, east: 1100, south: 2000, north: 2100 },
  { id: 'b', name: 'B', west: 1200, east: 1300, south: 2000, north: 2100 },
]);
const planarGeo = { features: planar, projection: 'identity' } as const;

it('anchors points in the fitted pixel space of a pre-projected topology', () => {
  const layout = compileGeoMap(pointSpec([{ id: 'a' }], planarGeo), OPTIONS);
  const { width, height } = layout.mapSize;
  const regions = decodeGeoViewSource(planar).collection;
  const projection = createProjection('identity', width, height, regions, 20);
  expect(centers(layout.pointMarks)).toEqual([
    ['a', captureGeoLabelGeometry('a', regions.features[0], projection).canonicalAnchor],
  ]);
});

it('preserves coordinate positions and explicit pointIds membership', () => {
  const data = [
    { id: 'west', x: 1025, y: 2050 },
    { id: 'east', x: 1250, y: 2050 },
  ];
  const spec = pointSpec(data, {
    ...planarGeo,
    insets: [
      { ...inset, projection: 'identity', label: 'B', featureIds: ['b'], pointIds: ['east'] },
    ],
  });
  const layout = compileGeoMap({ ...spec, points: { data, key, ...coords } }, OPTIONS);
  expect(pointKeys(layout.pointMarks)).toEqual(['west']);
  expect(layout.views?.map(({ viewId, pointMarks }) => [viewId, pointKeys(pointMarks)])).toEqual([
    ['root', ['west']],
    ['detail', ['east']],
  ]);
  const regions = decodeGeoViewSource(planar).collection.features;
  for (const [i, view] of (layout.views ?? []).entries()) {
    const { width, height } = view.mapSize;
    const p = createProjection('identity', width, height, regions[i], 20);
    expect(view.pointMarks.map(({ cx, cy, r }) => ({ center: [cx, cy], r }))).toEqual([
      { center: p([data[i].x, data[i].y]), r: 5 },
    ]);
  }
});

it('shows each feature point only in playback periods that have its row', () => {
  const data = [
    { id: 'FR', year: 2020 },
    { id: 'DE', year: 2021 },
  ];
  const spec = pointSpec(data, {}, { time: { field: 'year', type: 'quantitative' } });
  spec.playback = { gaps: 'drop' };
  expect(
    [0, 1].map((playbackT) => pointKeys(compileGeoMap(spec, { ...OPTIONS, playbackT }).pointMarks)),
  ).toEqual([['FR'], ['DE']]);
});

it('compiles feature points without mutating the authored spec', () => {
  const spec = pointSpec([{ id: 'FR' }]);
  const before = structuredClone(spec);
  expect(pointKeys(compileGeoMap(spec, OPTIONS).pointMarks)).toEqual(['FR']);
  expect(spec).toEqual(before);
});

function pointErrors(channels: Record<string, unknown>) {
  const errors: ValidationError[] = [];
  validateGeoMapSpec({ ...pointSpec([]), points: { data: [], ...channels } }, errors);
  return errors;
}
const pathsAndCodes = (errors: ValidationError[]) =>
  errors.map(({ path, code }) => ({ path, code }));

it.each([
  { name: 'longitude', channels: { longitude: coords.longitude } },
  { name: 'latitude', channels: { latitude: coords.latitude } },
  { name: 'longitude and latitude', channels: coords },
])('rejects feature placement combined with $name', ({ channels }) => {
  expect(pathsAndCodes(pointErrors({ feature: key, ...channels }))).toEqual([
    { path: '/points/feature', code: 'INVALID_VALUE' },
  ]);
});

it('requires both coordinates when feature placement is omitted and suggests feature', () => {
  const errors = pointErrors({});
  expect(pathsAndCodes(errors)).toEqual([
    { path: '/points/longitude', code: 'MISSING_FIELD' },
    { path: '/points/latitude', code: 'MISSING_FIELD' },
  ]);
  expect(errors.map(({ suggestion }) => suggestion)).toEqual([
    expect.stringMatching(/\bfeature\b/),
    expect.stringMatching(/\bfeature\b/),
  ]);
});

it.each([
  [{}, 'MISSING_FIELD'],
  [{ field: 15 }, 'INVALID_TYPE'],
])('requires a string feature field for %j', (feature, code) => {
  expect(pathsAndCodes(pointErrors({ feature }))).toEqual([
    { path: '/points/feature/field', code },
  ]);
});

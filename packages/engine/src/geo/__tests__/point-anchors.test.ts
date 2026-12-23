import type {
  GeoInset,
  GeoMapPointMark,
  GeoMapPointsLayer,
  GeoMapSpec,
} from '@opendata-ai/openchart-core';
import { geoContains, geoPath } from 'd3-geo';
import counties from 'us-atlas/counties-10m.json';
import atlas from 'us-atlas/states-10m.json';
import states from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import world from 'world-atlas/countries-50m.json';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { compileGeoMap } from '../compile-geo-map';
import { captureGeoLabelGeometry } from '../label-geometry';
import { featureAnchor, matchPointRowsToFeatures, pointLocations } from '../point-anchors';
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
  { present: 'longitude', missing: 'latitude', channels: { longitude: coords.longitude } },
  { present: 'latitude', missing: 'longitude', channels: { latitude: coords.latitude } },
])('reports only the missing $missing when a point has just $present', ({ missing, channels }) => {
  expect(pathsAndCodes(pointErrors(channels))).toEqual([
    { path: `/points/${missing}`, code: 'MISSING_FIELD' },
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

describe('feature anchors on the states atlas', () => {
  const options = { width: 800, height: 600 };
  const atlasSpec: GeoMapSpec = {
    type: 'map',
    geo: { features: atlas, projection: 'albersUsa' },
    data: [],
    encoding: {},
    legend: { show: false },
    points: { data: [{ region: '41' }], feature: { field: 'region', type: 'nominal' } },
  };

  it('draws the Oregon symbol inside the projected Oregon outline', () => {
    const layout = compileGeoMap(atlasSpec, options);
    expect(layout.pointMarks).toMatchObject([{ data: { region: '41' }, r: 5 }]);
    expect(layout.warnings.filter(({ code }) => code === 'POINT_NULL_PROJECTION')).toEqual([]);

    const { width, height } = layout.mapSize;
    const states = decodeGeoViewSource(atlas).collection;
    const oregon = states.features.find(({ id }) => id === '41');
    if (!oregon) throw new Error('The atlas is missing Oregon');
    const projection = createProjection('albersUsa', width, height, states, 20);
    const [{ cx, cy }] = layout.pointMarks;
    const location = projection.invert?.([cx, cy]);
    expect(location && geoContains(oregon, location)).toBe(true);
  });

  it('gives the Puerto Rico symbol and its tooltip to the inset without a point drop warning', () => {
    const layout = compileGeoMap(
      {
        ...atlasSpec,
        geo: {
          ...atlasSpec.geo,
          insets: [
            {
              id: 'pr',
              label: 'Puerto Rico',
              featureIds: ['72'],
              placement: 'bottom-right',
              width: 150,
              projection: 'mercator',
            },
          ],
        },
        points: {
          data: [{ region: '72', value: 'San Juan' }],
          feature: { field: 'region', type: 'nominal' },
          tooltip: { field: 'value', type: 'nominal' },
        },
      },
      options,
    );
    expect(
      layout.views?.map((view) => [view.viewId, view.pointMarks.map((mark) => mark.data)]),
    ).toEqual([
      ['root', []],
      ['pr', [{ region: '72', value: 'San Juan' }]],
    ]);
    expect(layout.warnings.map(({ code, context }) => [code, context])).toEqual([
      [
        'NULL_PROJECTION',
        {
          features: [
            'American Samoa',
            'Guam',
            'Commonwealth of the Northern Mariana Islands',
            'United States Virgin Islands',
          ],
        },
      ],
    ]);
    expect(layout.tooltipDescriptors.get('point:0')).toEqual({
      fields: [
        {
          label: 'value',
          role: 'value',
          source: { field: 'value', channel: 'tooltip' },
          value: 'San Juan',
        },
      ],
    });
  });

  it('keeps the authored region and treats an unusable region as absent in playback', () => {
    const row = { city: 'Paris', region: 'FR', year: 2020 };
    const spec: GeoMapSpec = {
      ...atlasSpec,
      geo: { features: EUROPE_TOPO, projection: 'mercator' },
      points: {
        data: [row, { city: 'Paris', region: ['FR'], year: 2021 }],
        feature: { field: 'region', type: 'nominal' },
        key: { field: 'city', type: 'nominal' },
        time: { field: 'year', type: 'quantitative' },
        tooltip: { field: 'region', type: 'nominal' },
      },
      playback: { gaps: 'drop' },
    };
    const playback = compileGeoMapPlayback(spec, options);
    expect(playback.base.pointMarks.map(({ key, data }) => [key, data])).toEqual([['Paris', row]]);
    expect(
      [0, 1].map((t) => playback.pointsAt(t).map(({ key, presence }) => [key, presence])),
    ).toEqual([[['Paris', 1]], [['Paris', 0]]]);
    expect(
      [0, 1].map((playbackT) =>
        compileGeoMap(spec, { ...options, playbackT }).pointMarks.map(({ data }) => data),
      ),
    ).toEqual([[row], []]);
    expect(playback.tooltipAt('point:Paris', 0)).toEqual({
      title: 'Paris, 2020',
      fields: [
        {
          label: 'region',
          role: 'value',
          source: { field: 'region', channel: 'tooltip' },
          value: 'FR',
        },
      ],
    });
  });

  it('warns about the unmatched row when a boundary has a non-scalar join property', () => {
    const europe = decodeGeoViewSource(EUROPE_TOPO).collection;
    const features = {
      ...europe,
      features: europe.features.map((feature) => ({
        ...feature,
        properties: feature.id === 'FR' ? { join: { toString: null } } : {},
      })),
    };
    const layout = compileGeoMap(
      {
        ...atlasSpec,
        geo: { features, idField: 'join', projection: 'mercator' },
        points: {
          data: [{ region: 'FR' }, { region: 'DE' }],
          feature: { field: 'region', type: 'nominal' },
        },
      },
      options,
    );
    expect(layout.pointMarks.map(({ data }) => data)).toEqual([{ region: 'DE' }]);
    expect(layout.warnings.map(({ code, context }) => [code, context])).toEqual([
      ['UNMATCHED_POINT_KEYS', { keys: ['FR'] }],
    ]);
  });

  // Missing only when absent: a null channel is a wrong type and an empty name an invalid value.
  it.each([
    [null, 'INVALID_TYPE'],
    [{ field: '' }, 'INVALID_VALUE'],
  ])('rejects a feature channel without a usable field: %j', (feature, code) => {
    const errors: ValidationError[] = [];
    validateGeoMapSpec({ ...atlasSpec, points: { data: [], feature } }, errors);
    expect(errors.map(({ path, code }) => [path, code])).toEqual([['/points/feature/field', code]]);
  });
});

describe('feature anchors on islands, tiny regions and ambiguous keys', () => {
  const options = { width: 800, height: 600 };
  const pointPadding = 20;
  const idChannel = { field: 'id', type: 'nominal' } as const;
  const countries = decodeGeoViewSource(world).collection;

  function symbolMap(geo: GeoMapSpec['geo'], ids: unknown[]): GeoMapSpec {
    return {
      type: 'map',
      geo,
      data: [],
      encoding: {},
      legend: { show: false },
      points: { data: ids.map((id) => ({ id })), feature: idChannel, key: idChannel },
    };
  }

  function largestIslandPlacements(
    marks: GeoMapPointMark[],
    projection: ReturnType<typeof createProjection>,
  ) {
    const path = geoPath(projection);
    return marks.map(({ key, cx, cy, r }) => {
      const country = countries.features.find(({ id }) => id === key);
      if (country?.geometry.type !== 'MultiPolygon') throw new Error(`Expected islands for ${key}`);
      const [largest] = country.geometry.coordinates
        .map((coordinates) => ({ type: 'Polygon' as const, coordinates }))
        .sort((a, b) => path.area(b) - path.area(a));
      const location = projection.invert?.([cx, cy]);
      return { key, r, insideLargestIsland: Boolean(location && geoContains(largest, location)) };
    });
  }

  it.each([
    'equalEarth',
    'naturalEarth1',
    'mercator',
    undefined,
  ] as const)('places New Zealand and Fiji points inside their largest projected islands under %s', (projection) => {
    const layout = compileGeoMap(
      symbolMap({ features: world, projection }, ['554', '242']),
      options,
    );
    const { width, height } = layout.mapSize;
    const fitted = createProjection(
      projection ?? 'equalEarth',
      width,
      height,
      countries,
      pointPadding,
    );
    expect(largestIslandPlacements(layout.pointMarks, fitted)).toEqual([
      { key: '554', r: 5, insideLargestIsland: true },
      { key: '242', r: 5, insideLargestIsland: true },
    ]);
    expect(layout.warnings).toEqual([]);
  });

  it('places the Fiji point on its island in the inset projection', () => {
    const layout = compileGeoMap(
      symbolMap(
        {
          features: world,
          projection: 'equalEarth',
          insets: [
            {
              id: 'fiji',
              label: 'Fiji',
              featureIds: ['242'],
              placement: 'bottom-right',
              width: 160,
              projection: 'mercator',
            },
          ],
        },
        ['242'],
      ),
      options,
    );
    const inset = layout.views?.find(({ viewId }) => viewId === 'fiji');
    const fiji = countries.features.find(({ id }) => id === '242');
    if (!inset || !fiji) throw new Error('Expected Fiji and its inset');
    const { width, height } = inset.mapSize;
    const fitted = createProjection('mercator', width, height, fiji, pointPadding);
    expect(layout.pointMarks).toEqual([]);
    expect(largestIslandPlacements(inset.pointMarks, fitted)).toEqual([
      { key: '242', r: 5, insideLargestIsland: true },
    ]);
    expect(layout.warnings).toEqual([]);
  });

  it('centers the Falls Church point on its drawn zero-area bounds', () => {
    const object = counties.objects.counties;
    const nearby = {
      ...counties,
      objects: {
        counties: {
          ...object,
          geometries: object.geometries.filter(({ id }) => id === '51610' || id === '51059'),
        },
      },
    };
    const layout = compileGeoMap(
      symbolMap({ features: nearby, projection: 'albersUsa' }, ['51610']),
      options,
    );
    const city = layout.features.find(({ id }) => id === '51610');
    if (!city?.path) throw new Error('Expected a drawn Falls Church feature');
    const { x, y, width, height } = city.bounds;
    expect(layout.pointMarks.map(({ key, cx, cy, r }) => ({ key, cx, cy, r }))).toEqual([
      {
        key: '51610',
        cx: expect.closeTo(x + width / 2, 10),
        cy: expect.closeTo(y + height / 2, 10),
        r: 5,
      },
    ]);
    expect(layout.warnings).toEqual([]);
  });

  it('draws the shared Australia point on the larger region and colors both regions', () => {
    const row = { id: '036', value: 12 };
    const layout = compileGeoMap(
      {
        ...symbolMap({ features: world, projection: 'equalEarth' }, ['036']),
        data: [row],
        encoding: { key: idChannel, color: { field: 'value', type: 'quantitative' } },
      },
      options,
    );
    const { width, height } = layout.mapSize;
    const fitted = createProjection('equalEarth', width, height, countries, pointPadding);
    expect(largestIslandPlacements(layout.pointMarks, fitted)).toEqual([
      { key: '036', r: 5, insideLargestIsland: true },
    ]);
    expect(
      layout.features.filter(({ id }) => id === '036').map(({ name, data }) => [name, data]),
    ).toEqual([
      ['Australia', row],
      ['Ashmore and Cartier Is.', row],
    ]);
    expect(layout.warnings.filter(({ code }) => code === 'UNMATCHED_POINT_KEYS')).toEqual([]);
  });

  it('ranks duplicate exact keys by area and folds only one exact spelling', () => {
    const regions = countries.features
      .filter(({ id }) => id === '036')
      .reverse()
      .map((feature) => ({ id: 'AU', properties: feature.properties ?? {}, feature }));
    const foldedRow = { id: 'au' };
    const match = (rows: Array<{ id: string }>, features: typeof regions) => {
      const matched = matchPointRowsToFeatures(
        rows,
        'id',
        features,
        'id',
        ({ feature }) => feature,
      );
      return {
        features: matched.features.map((feature) => feature?.properties.name),
        warnings: matched.warnings,
      };
    };
    const australia = regions.find(({ properties }) => properties.name === 'Australia');
    const islands = regions.find(({ properties }) => properties.name === 'Ashmore and Cartier Is.');
    if (!australia || !islands) throw new Error('Expected both atlas regions with the shared id');
    expect(match([foldedRow], regions)).toEqual({ features: ['Australia'], warnings: [] });
    const mixedCase = { ...islands, id: 'Au' };
    expect(match([{ id: 'AU' }, { id: 'Au' }, foldedRow], [...regions, mixedCase])).toEqual({
      features: ['Australia', 'Ashmore and Cartier Is.', undefined],
      warnings: [
        {
          code: 'UNMATCHED_POINT_KEYS',
          message: '1 point row(s) matched no geo feature. Keys: au.',
          context: { keys: ['au'] },
        },
      ],
    });
  });

  it('skips blank, whitespace-only and non-finite keys without warnings', () => {
    const features = [{ id: '06', properties: {} }];
    const rows = ['', ' \t', NaN, Infinity, -Infinity, '06'].map((id) => ({ id }));
    expect(matchPointRowsToFeatures(rows, 'id', features, 'id')).toEqual({
      features: [undefined, undefined, undefined, undefined, undefined, features[0]],
      warnings: [],
    });
  });

  it('includes the join’s zero-padding hint for an unmatched FIPS number', () => {
    const layout = compileGeoMap(
      symbolMap({ features: states, projection: 'albersUsa' }, [6, '06']),
      options,
    );
    expect(layout.pointMarks.map(({ key, data }) => [key, data])).toEqual([['06', { id: '06' }]]);
    expect(layout.warnings.filter(({ code }) => code === 'UNMATCHED_POINT_KEYS')).toEqual([
      {
        code: 'UNMATCHED_POINT_KEYS',
        message:
          '1 point row(s) matched no geo feature. Keys: 6. Data keys appear to need zero-padding (e.g. "1" -> "01").',
        context: { keys: ['6'] },
      },
    ]);
  });

  it('uses a named property on an id-less feature and leaves an unnamed feature unmatched', () => {
    const named: GeoJSON.Feature = {
      type: 'Feature',
      properties: { name: 'California' },
      geometry: { type: 'Point', coordinates: [-119, 37] },
    };
    const unnamed = { ...named, properties: null };
    expect(
      pointLocations(
        {
          data: [{ id: 'undefined' }, { id: 'California' }],
          feature: idChannel,
        },
        [unnamed, named],
        'name',
      ),
    ).toEqual({
      locations: [undefined, named],
      warnings: [
        {
          code: 'UNMATCHED_POINT_KEYS',
          message: '1 point row(s) matched no geo feature. Keys: undefined.',
          context: { keys: ['undefined'] },
        },
      ],
    });
  });

  it('treats a whitespace-only region as an absent point during playback', () => {
    const first = { id: 'point', region: '076', year: 2020 };
    const missing = { id: 'point', region: ' ', year: 2021 };
    const playback = compileGeoMapPlayback(
      {
        ...symbolMap({ features: world, projection: 'equalEarth' }, []),
        points: {
          data: [first, missing],
          key: idChannel,
          feature: { field: 'region', type: 'nominal' },
          time: { field: 'year', type: 'quantitative' },
        },
        playback: { gaps: 'drop' },
      },
      options,
    );
    expect(
      [0, 1].map((t) => playback.pointsAt(t).map(({ key, presence }) => [key, presence])),
    ).toEqual([[['point', 1]], [['point', 0]]]);
  });
});

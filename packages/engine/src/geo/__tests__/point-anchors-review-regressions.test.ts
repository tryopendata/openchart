import type { GeoMapPointMark, GeoMapSpec } from '@opendata-ai/openchart-core';
import { geoContains, geoPath } from 'd3-geo';
import counties from 'us-atlas/counties-10m.json';
import states from 'us-atlas/states-10m.json';
import { expect, it } from 'vitest';
import world from 'world-atlas/countries-50m.json';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { compileGeoMap } from '../compile-geo-map';
import { matchPointRowsToFeatures, pointLocations } from '../point-anchors';
import { createProjection } from '../projections';
import { decodeGeoViewSource } from '../view-geometry';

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
  const layout = compileGeoMap(symbolMap({ features: world, projection }, ['554', '242']), options);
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
    const matched = matchPointRowsToFeatures(rows, 'id', features, 'id', ({ feature }) => feature);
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

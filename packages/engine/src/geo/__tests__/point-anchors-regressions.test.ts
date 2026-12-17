import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { geoContains } from 'd3-geo';
import atlas from 'us-atlas/states-10m.json';
import { expect, it } from 'vitest';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { compileGeoMap } from '../compile-geo-map';
import { createProjection } from '../projections';
import { decodeGeoViewSource } from '../view-geometry';
import { EUROPE_TOPO } from './fixtures/region-topologies';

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

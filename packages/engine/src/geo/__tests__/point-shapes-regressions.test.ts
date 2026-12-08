import type { EncodingChannel, GeoMapPointsLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { validateSpec } from '../../compiler/validate';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { compileGeoMap } from '../compile-geo-map';
import { resolveGeoOverlay } from '../overlay-layout';
import { buildGeoReaderIndex } from '../reader-index';

const options = { width: 600, height: 420 };
const data = [
  { id: 'p', x: 25, y: 25, category: 'z', group: 'B', value: 25 },
  { id: 'q', x: 75, y: 75, category: 'a', group: 'A', value: 75 },
];
const category: EncodingChannel = { field: 'category', type: 'nominal' };
const palette = ['#336699', '#cc5500'];
const size: EncodingChannel = {
  field: 'value',
  type: 'quantitative',
  scale: { domain: [0, 100], range: [0, 60] },
};

function map(points: Partial<GeoMapPointsLayer> = {}): GeoMapSpec & { points: GeoMapPointsLayer } {
  return {
    type: 'map',
    geo: {
      projection: 'identity',
      features: {
        type: 'Topology',
        objects: {
          areas: {
            type: 'GeometryCollection',
            geometries: ['area', 'east'].map((id, index) => ({
              type: 'Polygon',
              id,
              arcs: [[index]],
            })),
          },
        },
        arcs: [
          [0, 100],
          [120, 140],
        ].map(([left, right]) => [
          [left, 0],
          [right, 0],
          [right, 100],
          [left, 100],
          [left, 0],
        ]),
      },
    },
    data: [],
    encoding: {},
    points: {
      data,
      longitude: { field: 'x', type: 'quantitative' },
      latitude: { field: 'y', type: 'quantitative' },
      key: { field: 'id', type: 'nominal' },
      ...points,
    },
  };
}

it('uses one swatch per category when color and shape encode the same field', () => {
  const layout = compileGeoMap(
    map({
      shape: { ...category, scale: { domain: ['a', 'z'], range: ['triangle', 'spike'] } },
      color: { ...category, scale: { type: 'ordinal', domain: ['z', 'a'], range: palette } },
    }),
    options,
  );
  expect(layout.pointCategoricalLegend?.entries).toEqual([
    { label: 'a', color: palette[1], shape: 'triangle' },
    { label: 'z', color: palette[0], shape: 'spike' },
  ]);
});

it('appends text-colored shape swatches and keeps the distribution on the color field', () => {
  const spec = map({
    shape: category,
    color: { field: 'group', type: 'nominal', scale: { type: 'ordinal', range: palette } },
  });
  const layout = compileGeoMap(
    {
      ...spec,
      colorKey: { distribution: true },
      legend: { position: 'right' },
    },
    options,
  );
  expect({
    position: layout.pointCategoricalLegend?.position,
    entries: layout.pointCategoricalLegend?.entries,
    distribution: layout.colorKeys?.points?.categories.map(({ value, count }) => [value, count]),
  }).toEqual({
    position: 'right',
    entries: [
      { label: 'B', color: palette[0], shape: 'circle' },
      { label: 'A', color: palette[1], shape: 'circle' },
      { label: 'z', color: layout.theme.colors.text, shape: 'circle' },
      { label: 'a', color: layout.theme.colors.text, shape: 'square' },
    ],
    distribution: [
      ['B', 1],
      ['A', 1],
    ],
  });
});

it.each([
  'top',
  'bottom',
  'top-left',
  'right',
] as const)('keeps the %s quantitative and categorical keys separate', (position) => {
  const layout = compileGeoMap(
    {
      ...map({
        shape: category,
        color: { field: 'value', type: 'quantitative', scale: { type: 'linear' } },
      }),
      legend: { position },
    },
    options,
  );
  const colors = layout.pointContinuousLegend!;
  const shapes = layout.pointCategoricalLegend!;
  const fillById = new Map(layout.pointMarks.map(({ key, fill }) => [key, fill]));
  expect({
    separate: colors.bounds.y + colors.bounds.height <= shapes.bounds.y,
    entries: shapes.entries,
  }).toEqual({
    separate: true,
    entries: [
      { label: 'z', color: fillById.get('p'), shape: 'circle' },
      { label: 'a', color: fillById.get('q'), shape: 'square' },
    ],
  });
});

it('uses the default range for an empty shape range and circles for missing categories', () => {
  const layout = compileGeoMap(
    map({
      shape: { ...category, scale: { range: [] } },
      data: [...data, { ...data[0], id: 'missing', category: null }],
    }),
    options,
  );
  const fill = layout.pointMarks.find(({ key }) => key === 'p')!.fill;
  expect({
    marks: Object.fromEntries(layout.pointMarks.map(({ key, shape }) => [key, shape])),
    entries: layout.pointCategoricalLegend?.entries,
    warnings: layout.warnings,
  }).toEqual({
    marks: { p: 'circle', q: 'square', missing: 'circle' },
    entries: [
      { label: 'z', color: fill, shape: 'circle' },
      { label: 'a', color: fill, shape: 'square' },
    ],
    warnings: [],
  });
});

it('indexes a spike with its projected base, fixed half-width and geometric height', () => {
  const spec = map({ shape: 'spike', size, data: data.slice(0, 1) });
  const layout = compileGeoMap(spec, options);
  const [mark] = layout.pointMarks;
  const points = buildGeoReaderIndex(spec, layout).records.flatMap(({ point }) =>
    point ? [point] : [],
  );
  expect(points).toEqual([{ cx: mark.cx, cy: mark.cy, r: 3.5, shape: 'spike', size: 15 }]);
});

it('keeps a spike obstacle at its screen-sized footprint when the map zooms', () => {
  const layouts = [12, 14].flatMap((axisTick) =>
    [330, 360, 680].map((width) =>
      compileGeoMap(
        {
          ...map({ shape: 'spike', size, data: [{ ...data[0], x: 50, y: 50, value: 100 }] }),
          legend: { show: false },
          theme: { fonts: { sizes: { axisTick } } },
          callouts: [
            {
              id: 'near-base',
              anchor: { kind: 'coordinate', space: 'source', x: 50, y: 50 },
              offset: { dx: -7, dy: -15 },
              text: 'Place',
            },
          ],
        },
        { width, height: 400 },
      ),
    ),
  );
  for (const layout of layouts) {
    const [{ cx, cy }] = layout.pointMarks;
    const overlay = resolveGeoOverlay(layout.labels!, { k: 2, tx: -cx, ty: -cy });
    expect({
      collided: overlay.labels
        .filter(
          ({ bounds }) =>
            bounds.x < cx + 3.5 &&
            bounds.x + bounds.width > cx - 3.5 &&
            bounds.y < cy &&
            bounds.y + bounds.height > cy - 60,
        )
        .map(({ id }) => id),
      presented: [...overlay.labels, ...overlay.notes].map(({ id }) => id),
    }).toEqual({ collided: [], presented: ['callout:near-base'] });
  }
});

it('fits tall spikes without reversing a narrow inset', () => {
  const spec = map({
    shape: 'spike',
    size,
    data: data.map((row, index) => ({ ...row, x: 123 + 14 * index, y: 0, value: 100 })),
  });
  const { views } = compileGeoMap(
    {
      ...spec,
      legend: { show: false },
      geo: {
        ...spec.geo,
        insets: [
          {
            id: 'east',
            label: 'East',
            width: 180,
            placement: 'bottom-right',
            featureIds: ['east'],
            pointIds: ['p', 'q'],
          },
        ],
      },
    },
    options,
  );
  const inset = views!.find(({ viewId }) => viewId === 'east')!;
  const [left, right] = inset.pointMarks;
  expect({
    westToEast: left.cx < right.cx,
    points: inset.pointMarks.map(({ key, cy, height }) => [
      key,
      cy >= 60 && cy <= inset.mapSize.height,
      height,
    ]),
  }).toEqual({
    westToEast: true,
    points: [
      ['p', true, 60],
      ['q', true, 60],
    ],
  });
});

it('freezes shape domain order from the input and sizes mixed playback points independently', () => {
  const spec = map({
    shape: { ...category, scale: { range: ['circle', 'spike', 'diamond'] } },
    data: [
      { ...data[0], time: '2020-01-01' },
      { ...data[1], time: '2020-01-01', value: 25 },
      { ...data[0], time: '2020-02-01', category: 'm', value: 75 },
      { ...data[1], time: '2020-02-01' },
    ],
    size: { ...size, scale: { domain: [0, 100], range: [0, 20] } },
    time: { field: 'time', type: 'temporal' },
  });
  const playback = compileGeoMapPlayback(spec, options);
  const first = compileGeoMap(spec, { ...options, playbackT: 0 });
  const pointShapes = (marks: typeof first.pointMarks) =>
    Object.fromEntries(marks.map(({ key, shape }) => [key, shape]));
  const fill = playback.base.pointMarks[0].fill;
  expect({
    first: pointShapes(first.pointMarks),
    base: pointShapes(playback.base.pointMarks),
    frames: [0, 0.5, 1].map((t) => playback.pointsAt(t)),
  }).toEqual({
    first: { p: 'circle', q: 'spike' },
    base: { p: 'diamond', q: 'spike' },
    frames: [5, 10, 15].map((height, i) => [
      {
        key: 'p',
        r: expect.closeTo([10, 10 * Math.SQRT2, 10 * Math.sqrt(3)][i], 12),
        fill,
        presence: 1,
        ariaLabel: 'p',
      },
      { key: 'q', r: 3.5, height, fill, presence: 1, ariaLabel: 'q' },
    ]),
  });
});

it.each([
  ['a null shape', null, '/points/shape', 'INVALID_TYPE'],
  ['a channel without a type', { field: 'category' }, '/points/shape/type', 'INVALID_TYPE'],
  ['an empty field', { ...category, field: '' }, '/points/shape/field', 'MISSING_FIELD'],
  [
    'a scalar range',
    { ...category, scale: { range: 'square' } },
    '/points/shape/scale/range',
    'INVALID_TYPE',
  ],
  [
    'a numeric range entry',
    { ...category, scale: { range: [2] } },
    '/points/shape/scale/range/0',
    'INVALID_TYPE',
  ],
])('rejects %s before compiling geometry', (_label, shape, path, code) => {
  const spec = map();
  const input = { ...spec, points: { ...spec.points, shape } };
  const { valid, errors, normalized } = validateSpec(input);
  expect({ valid, errors, normalized }).toEqual({
    valid: false,
    errors: [{ path, code, message: expect.any(String), suggestion: expect.any(String) }],
    normalized: null,
  });
  expect(() => compileGeoMap(input, options)).toThrow(
    `Invalid spec:\n${path}: ${errors[0].message}`,
  );
});

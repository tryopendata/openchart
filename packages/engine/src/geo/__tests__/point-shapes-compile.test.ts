import type {
  EncodingChannel,
  GeoMapPointShape,
  GeoMapPointsLayer,
  GeoMapSpec,
} from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { compileGeoMap } from '../compile-geo-map';
import { pointShapeBounds, pointShapePath } from '../point-shapes';

const geo: GeoMapSpec['geo'] = {
  projection: 'identity',
  features: {
    type: 'Topology',
    objects: {
      regions: {
        type: 'GeometryCollection',
        geometries: [
          { type: 'Polygon', id: 'a', arcs: [[0]] },
          { type: 'Polygon', id: 'b', arcs: [[1]] },
        ],
      },
    },
    arcs: [
      [
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 100],
        [0, 0],
      ],
      [
        [120, 0],
        [140, 0],
        [140, 20],
        [120, 20],
        [120, 0],
      ],
    ],
  },
};
const rows = [
  { id: 'p', x: 25, y: 25, value: 25, category: 'z' },
  { id: 'q', x: 75, y: 75, value: 50, category: 'a' },
];
const size: EncodingChannel = {
  field: 'value',
  type: 'quantitative',
  scale: { domain: [0, 100], range: [0, 20] },
};
const category: EncodingChannel = { field: 'category', type: 'nominal' };
const options = { width: 600, height: 400 };

function spec(
  overrides: Partial<GeoMapPointsLayer> = {},
): GeoMapSpec & { points: GeoMapPointsLayer } {
  return {
    type: 'map',
    geo,
    data: [],
    encoding: {},
    animation: false,
    watermark: false,
    points: {
      data: rows,
      longitude: { field: 'x', type: 'quantitative' },
      latitude: { field: 'y', type: 'quantitative' },
      key: { field: 'id', type: 'nominal' },
      ...overrides,
    },
  };
}

function shapes(overrides: Partial<GeoMapPointsLayer>) {
  const layout = compileGeoMap(spec(overrides), options);
  return Object.fromEntries(layout.pointMarks.map((mark) => [mark.key, mark.shape]));
}

const fixedShapes: GeoMapPointShape[] = ['circle', 'square', 'diamond', 'triangle', 'spike'];

it.each(fixedShapes)('compiles fixed %s marks with their absolute geometry', (shape) => {
  const { pointMarks } = compileGeoMap(spec({ shape }), options);
  const r = shape === 'spike' ? 3.5 : 5;
  const height = shape === 'spike' ? 20 : undefined;
  expect(
    pointMarks.map((mark) => ({
      key: mark.key,
      shape: mark.shape,
      r: mark.r,
      height: mark.height,
    })),
  ).toEqual(rows.map(({ id }) => ({ key: id, shape, r, height })));
  expect(pointMarks.map(({ path }) => path)).toEqual(
    pointMarks.map(({ cx, cy }) =>
      shape === 'circle' ? undefined : pointShapePath(shape, height ?? r, cx, cy),
    ),
  );
});

it('preserves the current circle positions, radii and fills when shape is omitted', () => {
  const input = spec({
    size,
    color: { ...category, scale: { domain: ['z', 'a'], range: ['#336699', '#cc5500'] } },
  });
  const layout = compileGeoMap({ ...input, legend: { show: false } }, options);
  expect(
    layout.pointMarks.map(({ key, shape, path, cx, cy, r, fill }) => ({
      key,
      shape,
      path,
      cx,
      cy,
      r,
      fill,
    })),
  ).toEqual([
    {
      key: 'q',
      shape: 'circle',
      path: undefined,
      cx: 296,
      cy: 260,
      r: 10 * Math.SQRT2,
      fill: '#cc5500',
    },
    { key: 'p', shape: 'circle', path: undefined, cx: 136, cy: 100, r: 10, fill: '#336699' },
  ]);
});

it('doubles spike height for twice the value on a zero-based scale', () => {
  const input = spec({
    shape: 'spike',
    size: { ...size, scale: { domain: [0, 100], range: [0, 60] } },
  });
  const { pointMarks } = compileGeoMap(input, options);
  expect(Object.fromEntries(pointMarks.map(({ key, r, height }) => [key, { r, height }]))).toEqual({
    p: { r: 3.5, height: 15 },
    q: { r: 3.5, height: 30 },
  });
});

it('assigns categories in first-seen order even when a category repeats', () => {
  const data = [
    ...rows,
    { ...rows[0], id: 'repeat' },
    { ...rows[0], id: 'r', category: 'm' },
    { ...rows[0], id: 's', category: 'b' },
  ];
  expect(shapes({ shape: category, data })).toEqual({
    p: 'circle',
    q: 'square',
    repeat: 'circle',
    r: 'diamond',
    s: 'triangle',
  });
});

it('pairs the authored ordinal domain and shape range and keys each category', () => {
  const shape: EncodingChannel = {
    ...category,
    type: 'ordinal',
    scale: { domain: ['a', 'z'], range: ['spike', 'triangle'] },
  };
  const layout = compileGeoMap(spec({ shape }), options);
  expect({
    marks: Object.fromEntries(layout.pointMarks.map((mark) => [mark.key, mark.shape])),
    key: layout.pointCategoricalLegend?.entries.map(({ label, shape }) => [label, shape]),
  }).toEqual({
    marks: { p: 'triangle', q: 'spike' },
    key: [
      ['a', 'spike'],
      ['z', 'triangle'],
    ],
  });
});

it('reuses shapes and warns once in dev mode beyond four categories', () => {
  const data = ['z', 'a', 'm', 'b', 'c'].map((category) => ({
    ...rows[0],
    id: category,
    category,
  }));
  const input = spec({ shape: category, data });
  const dev = compileGeoMap(input, { ...options, dev: true });
  expect({
    marks: Object.fromEntries(dev.pointMarks.map((mark) => [mark.key, mark.shape])),
    warnings: dev.warnings.map(({ code }) => code),
    productionWarnings: compileGeoMap(input, options).warnings.map(({ code }) => code),
  }).toEqual({
    marks: { z: 'circle', a: 'square', m: 'diamond', b: 'triangle', c: 'circle' },
    warnings: ['POINT_SHAPE_REUSED'],
    productionWarnings: [],
  });
});

it.each(fixedShapes.slice(1))('lays out the fixed %s size key on a common baseline', (shape) => {
  const { pointSizeLegend: key } = compileGeoMap(spec({ shape, size }), options);
  expect(key?.shape).toBe(shape);
  const values = key!.circles.map(({ value }) => value);
  expect(Math.max(...values)).toBe(100);
  expect(Math.min(...values)).toBeLessThan(100);
  const symbols = key!.circles.map(({ path, radius, cx, cy }) => {
    expect(path).toBe(pointShapePath(shape, radius, cx, cy));
    return pointShapeBounds(shape, radius, cx, cy);
  });
  const [first, ...rest] = symbols;
  const baseline = first.y + first.height;
  for (const [i, symbol] of rest.entries()) {
    expect(symbol.y + symbol.height).toBeCloseTo(baseline, 6);
    if (shape === 'spike') {
      const previous = symbols[i];
      expect(symbol.x >= previous.x + previous.width || previous.x >= symbol.x + symbol.width).toBe(
        true,
      );
    } else {
      expect(symbol.x + symbol.width / 2).toBeCloseTo(first.x + first.width / 2, 6);
    }
  }
});

it('uses circles in the size key when points vary by shape', () => {
  const { pointMarks, pointSizeLegend } = compileGeoMap(spec({ shape: category, size }), options);
  expect(pointMarks.map(({ key, shape }) => [key, shape])).toEqual([
    ['q', 'square'],
    ['p', 'circle'],
  ]);
  expect(pointSizeLegend?.shape ?? 'circle').toBe('circle');
  expect(pointSizeLegend?.circles.map(({ path }) => path)).toEqual([undefined, undefined]);
});

it('fits a boundary point with room for its full 60 px spike', () => {
  const input = spec({
    shape: 'spike',
    size: { ...size, scale: { domain: [0, 100] } },
    data: [{ id: 'edge', x: 50, y: 0, value: 100 }],
  });
  const { pointMarks, mapSize } = compileGeoMap(
    { ...input, legend: { show: false } },
    { width: 430, height: 300 },
  );
  expect(pointMarks.map(({ key, cy }) => [key, cy >= 60])).toEqual([['edge', true]]);
  expect(pointMarks[0].height).toBe(60);
  expect(pointMarks[0].cy).toBeLessThanOrEqual(mapSize.height);
});

it('rebuilds a shaped point path at its inset-local position', () => {
  const input = spec({ shape: 'diamond', data: [rows[0], { ...rows[1], x: 130, y: 10 }] });
  const layout = compileGeoMap(
    {
      ...input,
      geo: {
        ...geo,
        insets: [
          {
            id: 'remote',
            label: 'Remote',
            featureIds: ['b'],
            pointIds: ['q'],
            placement: 'bottom-right',
            width: 180,
          },
        ],
      },
    },
    { width: 800, height: 600 },
  );
  expect(
    layout.views?.map(({ viewId, pointMarks }) => [
      viewId,
      pointMarks.map(({ key, shape }) => [key, shape]),
    ]),
  ).toEqual([
    ['root', [['p', 'diamond']]],
    ['remote', [['q', 'diamond']]],
  ]);
  const [mark] = layout.views![1].pointMarks;
  expect(mark.path).toBe(pointShapePath('diamond', mark.r, mark.cx, mark.cy));
});

it('carries interpolated spike height and the fixed base radius through playback', () => {
  const data = [
    { ...rows[0], month: '2020-01-01' },
    { ...rows[0], month: '2020-02-01', value: 75 },
  ];
  const playback = compileGeoMapPlayback(
    spec({
      data,
      shape: 'spike',
      size: { ...size, scale: { domain: [0, 100], range: [0, 60] } },
      time: { field: 'month', type: 'temporal' },
    }),
    options,
  );
  expect(
    [0, 0.5, 1].map((t) =>
      playback.pointsAt(t).map(({ key, height, r, presence }) => ({ key, height, r, presence })),
    ),
  ).toEqual([15, 30, 45].map((height) => [{ key: 'p', height, r: 3.5, presence: 1 }]));
});

import type {
  EncodingChannel,
  GeoMapPointShape,
  GeoMapSpec,
  Rect,
} from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { compileGeoMap } from '../compile-geo-map';
import {
  pointShapeBounds,
  pointShapeContains,
  pointShapePath,
  SPIKE_BASE_WIDTH,
} from '../point-shapes';

type Vertex = [number, number];

const cx = 31.25;
const cy = 52.5;
const size = 12;
const closedShapes = ['circle', 'square', 'diamond', 'triangle'] satisfies GeoMapPointShape[];

/** Decode polygon commands and exact circular arc segments without rounding vertices. */
function readPath(path: string) {
  const tokens = path.match(/[a-z]|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/gi) ?? [];
  const vertices: Vertex[] = [];
  const arcs: { center: Vertex; area: number; radius: number }[] = [];
  let cursor = 0;
  let command = '';
  let x = 0;
  let y = 0;
  let closed = false;
  const next = () => Number(tokens[cursor++]);
  while (cursor < tokens.length) {
    if (/^[a-z]$/i.test(tokens[cursor])) command = tokens[cursor++];
    const relative = command === command.toLowerCase();
    const op = command.toUpperCase();
    if (op === 'Z') {
      closed = true;
      expect(cursor).toBe(tokens.length);
      break;
    }
    const startX = x;
    const startY = y;
    if (op === 'A') {
      const rx = next();
      const ry = next();
      next(); // Rotation has no effect on a circle.
      const large = next();
      const sweep = next();
      x = next() + (relative ? x : 0);
      y = next() + (relative ? y : 0);
      expect(rx).toBeCloseTo(ry, 9);
      const dx = (x - startX) / 2;
      const dy = (y - startY) / 2;
      const halfChord = Math.hypot(dx, dy);
      const radius = Math.max(rx, halfChord);
      const offset = Math.sqrt(Math.max(0, radius ** 2 - halfChord ** 2));
      const side = large === sweep ? -1 : 1;
      const minor = 2 * Math.asin(halfChord / radius);
      const angle = (large ? 2 * Math.PI - minor : minor) * (sweep ? 1 : -1);
      arcs.push({
        center: [
          (startX + x) / 2 - (side * dy * offset) / halfChord,
          (startY + y) / 2 + (side * dx * offset) / halfChord,
        ],
        area: (radius ** 2 * (angle - Math.sin(angle))) / 2,
        radius,
      });
    } else if (['M', 'L', 'H', 'V'].includes(op)) {
      if (op !== 'V') x = next() + (relative ? x : 0);
      if (op !== 'H') y = next() + (relative ? y : 0);
      if (op === 'M') command = relative ? 'l' : 'L';
    } else {
      throw new Error(`Unexpected point path command: ${command}`);
    }
    expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
    vertices.push([x, y]);
  }
  const start = vertices[0];
  const end = vertices.at(-1);
  return {
    vertices,
    arcs,
    closed: closed || (!!start && !!end && Math.hypot(start[0] - end[0], start[1] - end[1]) < 1e-9),
  };
}

/** Read a closed shape path and check it encloses the area of a circle of radius `size`. */
function equalAreaPath(shape: GeoMapPointShape) {
  const { vertices, arcs, closed } = readPath(pointShapePath(shape, size, cx, cy));
  expect(closed).toBe(true);
  let twiceArea = 0;
  let momentX = 0;
  let momentY = 0;
  for (const [i, [x, y]] of vertices.entries()) {
    const [nextX, nextY] = vertices[(i + 1) % vertices.length];
    const cross = x * nextY - y * nextX;
    twiceArea += cross;
    momentX += (x + nextX) * cross;
    momentY += (y + nextY) * cross;
  }
  const area = Math.abs(twiceArea / 2 + arcs.reduce((sum, arc) => sum + arc.area, 0));
  expect(Math.abs(area - Math.PI * size ** 2)).toBeLessThanOrEqual(1e-6);
  return { vertices, arcs, twiceArea, momentX, momentY };
}

// The circle is two half-circle arcs about the point, with no polygon corners of its own.
it.each(['circle'] as const)('draws a closed, centered, equal-area %s path', (shape) => {
  const { arcs } = equalAreaPath(shape);
  expect(arcs).toHaveLength(2);
  for (const { center, radius } of arcs) {
    expect(center[0]).toBeCloseTo(cx, 6);
    expect(center[1]).toBeCloseTo(cy, 6);
    expect(radius).toBeCloseTo(size, 6);
  }
});

// Polygons are straight-edged and centered by area: a square has two vertex columns, while
// a diamond and a triangle each have three.
it.each([
  { shape: 'square', corners: 4, columns: 2 },
  { shape: 'diamond', corners: 4, columns: 3 },
  { shape: 'triangle', corners: 3, columns: 3 },
] as const)('draws a closed, centered, equal-area $shape path', ({ shape, corners, columns }) => {
  const { vertices, arcs, twiceArea, momentX, momentY } = equalAreaPath(shape);
  expect(arcs).toEqual([]);
  expect(new Set(vertices.map((vertex) => vertex.join(','))).size).toBe(corners);
  expect(new Set(vertices.map(([x]) => x)).size).toBe(columns);
  expect(momentX / (3 * twiceArea)).toBeCloseTo(cx, 6);
  expect(momentY / (3 * twiceArea)).toBeCloseTo(cy, 6);
});

it('draws a 7 px spike base on its anchor and a tip one height above', () => {
  const { vertices, closed } = readPath(pointShapePath('spike', 48, cx, cy));
  expect(closed).toBe(true);
  expect(SPIKE_BASE_WIDTH).toBe(7);
  expect(
    [...new Map(vertices.map((v) => [v.join(','), v])).values()].sort((a, b) => a[0] - b[0]),
  ).toEqual([
    [cx - 3.5, cy],
    [cx, cy - 48],
    [cx + 3.5, cy],
  ]);
});

const allShapes: GeoMapPointShape[] = [...closedShapes, 'spike'];

it.each(allShapes)('encloses every %s path vertex in its bounds', (shape) => {
  const { x, y, width, height } = pointShapeBounds(shape, size, cx, cy);
  const { vertices } = readPath(pointShapePath(shape, size, cx, cy));
  expect(vertices[0]).toBeDefined();
  for (const [vx, vy] of vertices) {
    expect(vx).toBeGreaterThanOrEqual(x - 1e-6);
    expect(vx).toBeLessThanOrEqual(x + width + 1e-6);
    expect(vy).toBeGreaterThanOrEqual(y - 1e-6);
    expect(vy).toBeLessThanOrEqual(y + height + 1e-6);
  }
});

it.each(allShapes)('hits the interior and misses just outside the %s bounds', (shape) => {
  const { x, y, width, height } = pointShapeBounds(shape, size, cx, cy);
  const insideY = shape === 'spike' ? cy - size / 2 : cy;
  expect([
    pointShapeContains(shape, size, cx, cy, cx, insideY),
    pointShapeContains(shape, size, cx, cy, x - 0.01, insideY),
    pointShapeContains(shape, size, cx, cy, x + width + 0.01, insideY),
    pointShapeContains(shape, size, cx, cy, cx, y - 0.01),
    pointShapeContains(shape, size, cx, cy, cx, y + height + 0.01),
  ]).toEqual([true, false, false, false, false]);
});

it('hits a square corner outside the equal-area circle', () => {
  const offset = size * 0.8;
  expect([
    pointShapeContains('square', size, cx, cy, cx + offset, cy + offset),
    pointShapeContains('circle', size, cx, cy, cx + offset, cy + offset),
  ]).toEqual([true, false]);
});

it('hits near a spike tip and misses beside the tip inside its bounding box', () => {
  expect([
    pointShapeContains('spike', 48, cx, cy, cx, cy - 47),
    pointShapeContains('spike', 48, cx, cy, cx + 0.5, cy - 47),
  ]).toEqual([true, false]);
});

const coordinateSpec = {
  type: 'map',
  geo: {
    projection: 'identity',
    features: {
      type: 'Topology',
      objects: { area: { type: 'Polygon', id: 'a', arcs: [[0]] } },
      arcs: [
        [
          [0, 0],
          [100, 0],
          [100, 100],
          [0, 100],
          [0, 0],
        ],
      ],
    },
  },
  data: [],
  encoding: {},
  legend: { show: false },
  watermark: false,
  animation: false,
  points: {
    data: [{ id: 'p', x: 50, y: 50, value: 100 }],
    longitude: { field: 'x', type: 'quantitative' },
    latitude: { field: 'y', type: 'quantitative' },
    key: { field: 'id', type: 'nominal' },
  },
} satisfies GeoMapSpec;

const sizeChannel: EncodingChannel = {
  field: 'value',
  type: 'quantitative',
  scale: { domain: [0, 100], range: [0, 20] },
};

function overlaps(a: Rect, b: Rect) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

it.each([
  { shape: 'square', offset: { dx: 16, dy: 16 }, pointSize: sizeChannel },
  {
    shape: 'spike',
    offset: { dx: -8, dy: -46 },
    pointSize: { ...sizeChannel, scale: { domain: [0, 100] } },
  },
] satisfies {
  shape: GeoMapPointShape;
  offset: { dx: number; dy: number };
  pointSize: EncodingChannel;
}[])('keeps a coordinate callout clear of the $shape footprint', ({ shape, offset, pointSize }) => {
  const results = [12, 14].flatMap((axisTick) =>
    [330, 360, 680].map((width) => {
      const layout = compileGeoMap(
        {
          ...coordinateSpec,
          points: { ...coordinateSpec.points, shape, size: pointSize },
          theme: { fonts: { sizes: { axisTick } } },
          callouts: [
            {
              id: 'near',
              anchor: { kind: 'coordinate', space: 'source', x: 50, y: 50 },
              text: 'Place',
              offset,
            },
          ],
        },
        { width, height: 400 },
      );
      const { cx, cy } = layout.pointMarks[0];
      const half = 10 * Math.sqrt(Math.PI);
      const footprint =
        shape === 'square'
          ? { x: cx - half, y: cy - half, width: 2 * half, height: 2 * half }
          : { x: cx - 3.5, y: cy - 60, width: 7, height: 60 };
      const overlay = layout.labels!.initialOverlay;
      return {
        axisTick,
        width,
        colliding: overlay.labels
          .filter(({ bounds }) => overlaps(bounds, footprint))
          .map(({ id }) => id),
        presented: [...overlay.labels, ...overlay.notes].map(({ id }) => id),
      };
    }),
  );
  expect(results).toEqual(
    [12, 14].flatMap((axisTick) =>
      [330, 360, 680].map((width) => ({
        axisTick,
        width,
        colliding: [],
        presented: ['callout:near'],
      })),
    ),
  );
});

function shapeErrors(shape: unknown) {
  const errors: ValidationError[] = [];
  validateGeoMapSpec({ ...coordinateSpec, points: { ...coordinateSpec.points, shape } }, errors);
  return errors;
}

it('rejects an unknown fixed shape once and suggests the closest name', () => {
  expect(shapeErrors('trianlge')).toEqual([
    expect.objectContaining({
      path: '/points/shape',
      code: 'INVALID_VALUE',
      suggestion: expect.stringContaining('triangle'),
    }),
  ]);
});

it.each([
  ['a non-categorical channel', { field: 'id', type: 'quantitative' }, '/points/shape/type'],
  ['a channel without a field', { type: 'nominal' }, '/points/shape/field'],
  ['a channel with a numeric field', { type: 'nominal', field: 7 }, '/points/shape/field'],
  [
    'an invalid range entry',
    { field: 'id', type: 'nominal', scale: { range: ['square', 'hexagon'] } },
    '/points/shape/scale/range/1',
  ],
])('reports one error for %s', (_description, shape, path) => {
  expect(shapeErrors(shape).map((error) => error.path)).toEqual([path]);
});

it('uses circle hit testing for a legacy point with no shape', () => {
  expect([
    Reflect.apply(pointShapeContains, undefined, [undefined, size, cx, cy, cx, cy - size]),
    Reflect.apply(pointShapeContains, undefined, [undefined, size, cx, cy, cx + size, cy + size]),
  ]).toEqual([true, false]);
});

it.each([
  ['star', '/points/shape', 'Unknown point shape "star".'],
  [
    { field: 'id', type: 'nominal', scale: { range: ['square', 'star'] } },
    '/points/shape/scale/range/1',
    'Unknown point shape "star" in scale.range.',
  ],
])('names the unknown shape at %j', (shape, path, message) => {
  expect(shapeErrors(shape)).toEqual([
    { path, code: 'INVALID_VALUE', message, suggestion: expect.stringContaining('circle') },
  ]);
});

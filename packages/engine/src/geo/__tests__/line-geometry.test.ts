import { geoConicEqualArea, geoEqualEarth } from 'd3-geo';
import { describe, expect, it } from 'vitest';
import {
  arcControlPoint,
  arcCubic,
  cubicLineGeometry,
  flattenFlowOutline,
  flowShapeFromPath,
  flowStartWidth,
  greatCircleLineGeometry,
  type ScreenPoint,
  straightLineGeometry,
} from '../line-geometry';

function vertices(path: string): ScreenPoint[] {
  const numbers = path
    .split(/[MLCQZ\s]+/)
    .filter(Boolean)
    .map(Number);
  const points: ScreenPoint[] = [];
  for (let index = 0; index < numbers.length; index += 2) {
    points.push({ x: numbers[index], y: numbers[index + 1] });
  }
  return points;
}

const start = { x: 10, y: 15 };
const end = { x: 110, y: 15 };

type Cubic = [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint];

function sample([p0, p1, p2, p3]: Cubic, t: number): ScreenPoint {
  const s = 1 - t;
  return {
    x: s ** 3 * p0.x + 3 * s ** 2 * t * p1.x + 3 * s * t ** 2 * p2.x + t ** 3 * p3.x,
    y: s ** 3 * p0.y + 3 * s ** 2 * t * p1.y + 3 * s * t ** 2 * p2.y + t ** 3 * p3.y,
  };
}

function referenceLength(cubic: Cubic): number {
  let previous = sample(cubic, 0);
  let length = 0;
  for (let step = 1; step <= 4096; step++) {
    const point = sample(cubic, step / 4096);
    length += Math.hypot(point.x - previous.x, point.y - previous.y);
    previous = point;
  }
  return length;
}

const curves: { name: string; cubic: Cubic }[] = [
  { name: 'asymmetric', cubic: [start, { x: 55, y: -45 }, { x: 45, y: 95 }, end] },
  { name: 'loop', cubic: [start, { x: 140, y: 80 }, { x: -90, y: 135 }, start] },
  { name: 'flat endpoint', cubic: [start, { x: 5, y: 160 }, end, end] },
];

describe('map flow path geometry', () => {
  it.each([
    [0.2, 0.2],
    [0.5, 0.5],
    [0.75, 0.75],
    [1, 0.75],
    [4, 1],
  ])('starts a %f px flow at %f px', (width, startWidth) => {
    expect(flowStartWidth(width)).toBe(startWidth);
  });

  it('returns the straight centerline and its full length', () => {
    const { centerline, cubic, length } = straightLineGeometry({ x: 1, y: 2 }, { x: 4, y: 6 });
    const expected = [
      { x: 1, y: 2 },
      { x: 2, y: expect.closeTo(10 / 3, 6) },
      { x: 3, y: expect.closeTo(14 / 3, 6) },
      { x: 4, y: 6 },
    ];
    expect(centerline).toMatch(/^M [^A-Za-z]+ C [^A-Za-z]+$/);
    expect(vertices(centerline)).toEqual(expected);
    expect(cubic).toEqual(expected);
    expect(length).toBe(5);
  });

  it('bends west-to-east arcs upward and reversed arcs to the opposite side', () => {
    expect([arcControlPoint(start, end), arcControlPoint(end, start)]).toEqual([
      { x: 60, y: -5 },
      { x: 60, y: 35 },
    ]);
  });

  it('elevates the original quadratic without changing its sampled curve', () => {
    const arc = cubicLineGeometry(...arcCubic(start, end));
    const q = arcControlPoint(start, end);
    expect(arc.centerline).toMatch(/^M .* C /);
    expect(vertices(arc.centerline)).toEqual(arc.cubic);
    for (const t of [0.25, 0.5, 0.75]) {
      const point = sample(arc.cubic!, t);
      const s = 1 - t;
      const x = s ** 2 * start.x + 2 * s * t * q.x + t ** 2 * end.x;
      const y = s ** 2 * start.y + 2 * s * t * q.y + t ** 2 * end.y;
      expect(Math.hypot(point.x - x, point.y - y)).toBeLessThan(1e-6);
    }
  });

  it.each(curves)('measures the full $name cubic centerline', ({ cubic }) => {
    const reference = referenceLength(cubic);
    const geometry = cubicLineGeometry(...cubic);
    expect(geometry).toEqual({
      centerline: expect.stringMatching(/^M .* C /),
      cubic,
      length: expect.closeTo(reference, 2),
    });
    expect(vertices(geometry.centerline)).toEqual(cubic);
  });

  it('keeps the integrated head in the outline when the cubic doubles back', () => {
    const line = cubicLineGeometry(
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 100, y: 0 },
      { x: 99, y: 0 },
    );
    const { head, shape } = flowShapeFromPath(line.centerline, { width: 4, arrow: true });
    expect(head).toEqual([
      { x: 89.01, y: -4.25 },
      { x: 99, y: 0 },
      { x: 89.01, y: 4.25 },
    ]);
    expect(flattenFlowOutline(shape)?.[0]).toEqual(expect.arrayContaining(head!));
  });

  it('retains the full centerline when the shape gains a head at 8 px', () => {
    const origin = { x: 0, y: 0 };
    const options = { width: 12, arrow: true };
    const short = straightLineGeometry(origin, { x: 7, y: 0 });
    const threshold = straightLineGeometry(origin, { x: 8, y: 0 });
    expect([short.length, threshold.length]).toEqual([7, 8]);
    expect(
      [short, threshold].map(({ centerline }) => flowShapeFromPath(centerline, options).head),
    ).toEqual([
      undefined,
      [
        { x: 4.8, y: -7.5 },
        { x: 8, y: 0 },
        { x: 4.8, y: 7.5 },
      ],
    ]);
  });

  it('samples off-chord vertices on a conic projection', () => {
    const projection = geoConicEqualArea().rotate([98, 0]).parallels([29.5, 45.5]);
    const a: [number, number] = [-122.3, 47.6];
    const b: [number, number] = [-71.1, 42.3];
    const line = greatCircleLineGeometry(a, b, (coordinates) => {
      const [x, y] = projection(coordinates)!;
      return { x, y };
    })!;
    const points = vertices(line.centerline);
    const [first] = points;
    const middle = points[16];
    const last = points.at(-1)!;
    expect([first.x, first.y]).toEqual(projection(a));
    expect([last.x, last.y]).toEqual(projection(b));
    expect(
      Math.abs(
        (last.x - first.x) * (middle.y - first.y) - (last.y - first.y) * (middle.x - first.x),
      ),
    ).toBeGreaterThan(100);
  });

  it('splits a dateline crossing under Equal Earth without drawing across the map', () => {
    const projection = geoEqualEarth();
    const line = greatCircleLineGeometry([170, 20], [-170, 25], (coordinates) => {
      const [x, y] = projection(coordinates)!;
      return { x, y };
    })!;
    const subpaths = line.centerline.split('M ').filter(Boolean).map(vertices);
    expect(subpaths.map((points) => points.every(({ x }) => x > 480))).toEqual([true, false]);
    expect(subpaths[1].every(({ x }) => x < 480)).toBe(true);
    expect(line.length).toBeLessThan(100);
  });

  it('retains an arrow and visible destination-side segment just beyond the dateline', () => {
    const projection = geoEqualEarth();
    const project = (coordinates: [number, number]) => {
      const [x, y] = projection(coordinates)!;
      return { x, y };
    };
    const destination: [number, number] = [179.9, 0];
    const line = greatCircleLineGeometry([-120, 0], destination, project)!;
    const subpaths = line.centerline.split('M ').filter(Boolean).map(vertices);
    expect(subpaths.map((points) => points.every(({ x }) => x < 480))).toEqual([true, false]);
    expect(subpaths[1].every(({ x }) => x > 480)).toBe(true);
    const [left, tip, right] = flowShapeFromPath(line.centerline, { width: 4, arrow: true }).head!;
    const { x, y } = project(destination);
    expect(subpaths[1].at(-1)).toEqual({ x, y });
    expect(tip).toEqual({ x: expect.closeTo(x, 2), y: expect.closeTo(y, 2) });
    expect(Math.min(left.x, right.x)).toBeGreaterThan(tip.x);
  });

  it('sums both visible sections of a clipped great circle without bridging the gap', () => {
    const project = ([lon]: [number, number]) =>
      lon > -10 && lon < 10 ? null : { x: lon * 10, y: 0 };
    const line = greatCircleLineGeometry([-30, 0], [30, 0], project)!;
    const sections = line.centerline.split('M ').filter(Boolean).map(vertices);
    expect(sections.map((section) => [section[0].x, section.at(-1)?.x])).toEqual([
      [-300, expect.closeTo(-112.5)],
      [expect.closeTo(112.5), 300],
    ]);
    expect(line.length).toBeCloseTo(375);
    expect(flowShapeFromPath(line.centerline, { width: 4, arrow: true }).head).toEqual([
      { x: 290, y: -4.25 },
      { x: 300, y: 0 },
      { x: 290, y: 4.25 },
    ]);
  });

  it('ends at the last visible sample when the destination is clipped', () => {
    const project = ([lon]: [number, number]) => (lon > 20 ? null : { x: lon * 10, y: 0 });
    const line = greatCircleLineGeometry([-30, 0], [30, 0], project)!;
    expect(vertices(line.centerline).at(-1)).toEqual({ x: expect.closeTo(187.5), y: 0 });
    expect(line.length).toBeCloseTo(487.5);
  });
});

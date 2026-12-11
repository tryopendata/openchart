import { geoConicEqualArea, geoEqualEarth } from 'd3-geo';
import { describe, expect, it } from 'vitest';
import {
  arcControlPoint,
  arcLineGeometry,
  cubicLineGeometry,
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

function referenceLength(cubic: Cubic, from = 0): number {
  let previous = sample(cubic, from);
  let length = 0;
  for (let step = 1; step <= 4096; step++) {
    const point = sample(cubic, from + ((1 - from) * step) / 4096);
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
  it('returns a straight chord and its full length without an arrow', () => {
    expect(straightLineGeometry({ x: 1, y: 2 }, { x: 4, y: 6 }, null)).toEqual({
      path: 'M 1 2 L 4 6',
      length: 5,
      cubic: [
        { x: 1, y: 2 },
        { x: 2, y: 2 + 4 / 3 },
        { x: 3, y: 2 + 8 / 3 },
        { x: 4, y: 6 },
      ],
    });
  });

  it('bends west-to-east arcs upward and reversed arcs to the opposite side', () => {
    expect([arcControlPoint(start, end), arcControlPoint(end, start)]).toEqual([
      { x: 60, y: -5 },
      { x: 60, y: 35 },
    ]);
  });

  it('elevates the original quadratic without changing its sampled curve', () => {
    const arc = arcLineGeometry(start, end, null);
    const q = arcControlPoint(start, end);
    expect(arc.path).toMatch(/^M .* C /);
    expect(vertices(arc.path)).toEqual(arc.cubic);
    for (const t of [0.25, 0.5, 0.75]) {
      const point = sample(arc.cubic!, t);
      const s = 1 - t;
      const x = s ** 2 * start.x + 2 * s * t * q.x + t ** 2 * end.x;
      const y = s ** 2 * start.y + 2 * s * t * q.y + t ** 2 * end.y;
      expect(Math.hypot(point.x - x, point.y - y)).toBeLessThan(1e-6);
    }
  });

  it.each(curves)('measures and trims the $name cubic', ({ cubic }) => {
    const [p0, p1, p2, p3] = cubic;
    const full = cubicLineGeometry(...cubic, null);
    expect(vertices(full.path)).toEqual(cubic);
    expect(full.cubic).toEqual(cubic);
    const reference = referenceLength(cubic);
    expect(Math.abs(full.length - reference) / reference).toBeLessThan(0.005);

    const trimmed = cubicLineGeometry(...cubic, { strokeWidth: 4 });
    expect(trimmed.cubic).toEqual(cubic);
    const [first, ctrl1, ctrl2, base] = vertices(trimmed.path);
    const [tip, side1, side2] = vertices(trimmed.arrowPath!);
    expect(first).toEqual(p0);
    expect(tip).toEqual(p3);
    const tangentStart = p2 === p3 ? p1 : p2;
    const tangentLength = Math.hypot(p3.x - tangentStart.x, p3.y - tangentStart.y);
    const tx = (p3.x - tangentStart.x) / tangentLength;
    const ty = (p3.y - tangentStart.y) / tangentLength;
    const center = { x: (side1.x + side2.x) / 2, y: (side1.y + side2.y) / 2 };
    expect((p3.x - center.x) * ty - (p3.y - center.y) * tx).toBeCloseTo(0, 9);
    expect((p3.x - center.x) * tx + (p3.y - center.y) * ty).toBeGreaterThan(0);
    expect((base.x - center.x) * tx + (base.y - center.y) * ty).toBeCloseTo(0, 9);
    expect(Math.hypot(base.x - center.x, base.y - center.y)).toBeLessThanOrEqual(
      Math.hypot(side1.x - center.x, side1.y - center.y),
    );
    expect(
      ((side1.x - side2.x) * (p3.x - tangentStart.x) +
        (side1.y - side2.y) * (p3.y - tangentStart.y)) /
        tangentLength,
    ).toBeCloseTo(0, 9);
    expect(Math.hypot(side1.x - side2.x, side1.y - side2.y)).toBeCloseTo(8.5, 9);
    const t = (ctrl1.x - p0.x) / (p1.x - p0.x);
    expect(referenceLength(cubic, t)).toBeCloseTo(10, 2);
    expect(sample([first, ctrl1, ctrl2, base], 0.5)).toEqual({
      x: expect.closeTo(sample(cubic, t / 2).x, 9),
      y: expect.closeTo(sample(cubic, t / 2).y, 9),
    });
    expect(trimmed.length).toBeCloseTo(reference - 10, 2);
  });

  it('keeps the arrow on the terminal tangent when the curve doubles back', () => {
    const cubic: Cubic = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 100, y: 0 },
      { x: 99, y: 0 },
    ];
    const line = cubicLineGeometry(...cubic, { strokeWidth: 4 });
    const [tip, a, b] = vertices(line.arrowPath!);
    const base = vertices(line.path).at(-1)!;
    expect(tip).toEqual(cubic[3]);
    expect(base.x).toBeGreaterThan(tip.x);
    expect([a.x, b.x]).toEqual([expect.closeTo(base.x, 9), expect.closeTo(base.x, 9)]);
    expect(a.y).toBeCloseTo(-b.y, 9);
    expect(a.y).not.toBe(0);
  });

  it('uses the same cubic polygon when an arrow is too short or capped at 40%', () => {
    const arrow = { strokeWidth: 12 };
    const first = { x: 0, y: 0 };
    const short = { x: 7, y: 0 };
    const long = { x: 8, y: 0 };
    const noHead = cubicLineGeometry(first, first, short, short, arrow);
    expect(noHead).toEqual({
      path: 'M 0 0 C 0 0 7 0 7 0',
      cubic: [first, first, short, short],
      length: 7,
    });
    const head = cubicLineGeometry(first, first, long, long, arrow);
    expect(head.cubic).toEqual([first, first, long, long]);
    expect(head.length).toBeCloseTo(4.8, 8);
    expect(vertices(head.path).at(-1)).toEqual({ x: expect.closeTo(4.8, 4), y: 0 });
    expect(vertices(head.arrowPath!)).toEqual([
      long,
      { x: expect.closeTo(4.8, 4), y: 1.36 },
      { x: expect.closeTo(4.8, 4), y: -1.36 },
    ]);
  });

  it('keeps the shortened arc on the original curve and ends at the arrow base', () => {
    const uncut = arcLineGeometry(start, end, null);
    const arc = arcLineGeometry(start, end, { strokeWidth: 4 });
    const [origin, control, , last] = vertices(arc.path);
    const [tip, side1, side2] = vertices(arc.arrowPath!);
    const t = (last.x - start.x) / (end.x - start.x);
    expect(origin).toEqual(start);
    expect(tip).toEqual(end);
    expect(control).toEqual({
      x: expect.closeTo(10 + (100 * t) / 3, 12),
      y: expect.closeTo(15 - (40 * t) / 3, 12),
    });
    expect(last.y).toBeCloseTo(15 - 40 * t * (1 - t), 8);
    expect((side1.x + side2.x) / 2).toBeCloseTo(last.x, 2);
    expect((side1.y + side2.y) / 2).toBeCloseTo(last.y, 2);
    expect(Math.abs((side1.x - side2.x) / (side1.y - side2.y))).toBeCloseTo(0.4, 8);
    expect(arc.length).toBeCloseTo(uncut.length - 10, 6);
  });

  it('omits an arrow below 8 px and clamps the arrow at 40% on an 8 px chord', () => {
    const arrow = { strokeWidth: 12 };
    expect(straightLineGeometry({ x: 0, y: 0 }, { x: 7, y: 0 }, arrow)).toEqual({
      path: 'M 0 0 L 7 0',
      length: 7,
      cubic: [
        { x: 0, y: 0 },
        { x: expect.closeTo(7 / 3, 12), y: 0 },
        { x: expect.closeTo(14 / 3, 12), y: 0 },
        { x: 7, y: 0 },
      ],
    });
    const result = straightLineGeometry({ x: 0, y: 0 }, { x: 8, y: 0 }, arrow);
    expect(vertices(result.path)).toEqual([
      { x: 0, y: 0 },
      { x: 4.8, y: 0 },
    ]);
    expect(vertices(result.arrowPath!)).toEqual([
      { x: 8, y: 0 },
      { x: 4.8, y: 1.36 },
      { x: 4.8, y: -1.36 },
    ]);
    expect(result.length).toBeCloseTo(4.8);
  });

  it('samples off-chord vertices on a conic projection', () => {
    const projection = geoConicEqualArea().rotate([98, 0]).parallels([29.5, 45.5]);
    const a: [number, number] = [-122.3, 47.6];
    const b: [number, number] = [-71.1, 42.3];
    const line = greatCircleLineGeometry(
      a,
      b,
      (coordinates) => {
        const [x, y] = projection(coordinates)!;
        return { x, y };
      },
      null,
    )!;
    const points = vertices(line.path);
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
    const line = greatCircleLineGeometry(
      [170, 20],
      [-170, 25],
      (coordinates) => {
        const [x, y] = projection(coordinates)!;
        return { x, y };
      },
      null,
    )!;
    const subpaths = line.path.split('M ').filter(Boolean).map(vertices);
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
    const line = greatCircleLineGeometry([-120, 0], destination, project, { strokeWidth: 4 })!;
    const subpaths = line.path.split('M ').filter(Boolean).map(vertices);
    expect(subpaths.map((points) => points.every(({ x }) => x < 480))).toEqual([true, false]);
    expect(subpaths[1].every(({ x }) => x > 480)).toBe(true);
    const [tip, side1, side2] = vertices(line.arrowPath!);
    const base = subpaths[1].at(-1)!;
    expect(tip).toEqual(project(destination));
    expect(base.x).toBeCloseTo((side1.x + side2.x) / 2);
    expect(base.x).toBeGreaterThan(tip.x);
  });

  it('shortens only the final subpath of a clipped great circle', () => {
    const project = ([lon]: [number, number]) =>
      lon > -10 && lon < 10 ? null : { x: lon * 10, y: 0 };
    const uncut = greatCircleLineGeometry([-30, 0], [30, 0], project, null)!;
    const line = greatCircleLineGeometry([-30, 0], [30, 0], project, { strokeWidth: 4 })!;
    expect(line.path.split('M ').filter(Boolean)[0]).toEqual(
      uncut.path.split('M ').filter(Boolean)[0],
    );
    expect(vertices(line.path).at(-1)).toEqual({ x: 290, y: 0 });
    expect(vertices(line.arrowPath!)).toEqual([
      { x: 300, y: 0 },
      { x: 290, y: 4.25 },
      { x: 290, y: -4.25 },
    ]);
    expect(line.length).toBeCloseTo(uncut.length - 10);
  });

  it('leaves the last visible segment unshortened when the destination is clipped', () => {
    const project = ([lon]: [number, number]) => (lon > 20 ? null : { x: lon * 10, y: 0 });
    const uncut = greatCircleLineGeometry([-30, 0], [30, 0], project, null);
    const line = greatCircleLineGeometry([-30, 0], [30, 0], project, { strokeWidth: 4 });
    expect(line).toEqual(uncut);
    expect(vertices(line!.path).at(-1)?.x).toBeCloseTo(187.5);
  });
});

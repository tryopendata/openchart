import { geoConicEqualArea, geoEqualEarth } from 'd3-geo';
import { describe, expect, it } from 'vitest';
import {
  arcControlPoint,
  arcLineGeometry,
  greatCircleLineGeometry,
  type ScreenPoint,
  straightLineGeometry,
} from '../line-geometry';

function vertices(path: string): ScreenPoint[] {
  const numbers = path
    .split(/[MLQZ\s]+/)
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

describe('map flow path geometry', () => {
  it('returns a straight chord and its full length without an arrow', () => {
    expect(straightLineGeometry({ x: 1, y: 2 }, { x: 4, y: 6 }, null)).toEqual({
      path: 'M 1 2 L 4 6',
      length: 5,
    });
  });

  it('bends west-to-east arcs upward and reversed arcs to the opposite side', () => {
    expect([arcControlPoint(start, end), arcControlPoint(end, start)]).toEqual([
      { x: 60, y: -5 },
      { x: 60, y: 35 },
    ]);
  });

  it('keeps the shortened arc on the original curve and ends at the arrow base', () => {
    const uncut = arcLineGeometry(start, end, null);
    const arc = arcLineGeometry(start, end, { strokeWidth: 4 });
    const [origin, control, last] = vertices(arc.path);
    const [tip, side1, side2] = vertices(arc.arrowPath!);
    const t = (last.x - start.x) / (end.x - start.x);
    expect(origin).toEqual(start);
    expect(tip).toEqual(end);
    expect(control).toEqual({ x: 10 + 50 * t, y: 15 - 20 * t });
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

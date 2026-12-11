import { expect, it } from 'vitest';
import { type BundleInput, bundleLines as bundle } from '../line-bundles';
import { arcLineGeometry, type ScreenPoint } from '../line-geometry';

const origin = { x: 0, y: 0 };
const radians = (degrees: number) => (degrees * Math.PI) / 180;
const vector = (degrees: number, length: number): ScreenPoint => ({
  x: length * Math.cos(radians(degrees)),
  y: length * Math.sin(radians(degrees)),
});
const subtract = (a: ScreenPoint, b: ScreenPoint): ScreenPoint => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: ScreenPoint, b: ScreenPoint) => a.x * b.x + a.y * b.y;
const bundleLines = (lines: BundleInput[]) => bundle(lines).map(({ cubic }) => cubic);

function outgoing(key: string, angle: number, strokeWidth: number, chord = 100): BundleInput {
  return {
    key,
    startAnchor: 'origin',
    endAnchor: key,
    start: origin,
    end: vector(angle, chord),
    strokeWidth,
  };
}

it('stacks fan-out slices by angle across the summed width', () => {
  const lines = [
    outgoing('a', 40, 5, 110),
    outgoing('b', 180, 4),
    outgoing('z', 0, 2),
    outgoing('m', 20, 3),
  ];
  const [high, singleton, low, middle] = bundleLines(lines);
  const direction = Math.atan2(
    3 * Math.sin(radians(20)) + 5 * Math.sin(radians(40)),
    2 + 3 * Math.cos(radians(20)) + 5 * Math.cos(radians(40)),
  );
  const unit = { x: Math.cos(direction), y: Math.sin(direction) };
  const normal = { x: -unit.y, y: unit.x };
  const stacked = [low, middle, high];
  const offsets = stacked.map(([start]) => dot(start, normal));
  expect(offsets).toEqual([
    expect.closeTo(-4, 10),
    expect.closeTo(-1.5, 10),
    expect.closeTo(2.5, 10),
  ]);
  expect(offsets[2] + 2.5 - (offsets[0] - 1)).toBeCloseTo(10, 10);
  for (const [start, control] of stacked) {
    expect(dot(start, unit)).toBeCloseTo(0, 10);
    expect(subtract(control, start)).toEqual({
      x: expect.closeTo(30 * unit.x, 10),
      y: expect.closeTo(30 * unit.y, 10),
    });
  }
  for (const [cubic, line] of [
    [high, lines[0]],
    [low, lines[2]],
    [middle, lines[3]],
  ] as const) {
    expect(cubic.slice(2)).toEqual(arcLineGeometry(line.start, line.end, null).cubic?.slice(2));
  }
  expect(singleton).toEqual(arcLineGeometry(lines[1].start, lines[1].end, null).cubic);
});

it('bundles both ends independently and preserves the unshared controls', () => {
  const shared = { ...outgoing('through', 0, 4), endAnchor: 'destination' };
  const leaves = outgoing('leaves', 10, 4);
  const arrives: BundleInput = {
    key: 'arrives',
    startAnchor: 'other',
    endAnchor: 'destination',
    start: subtract(shared.end, vector(10, 100)),
    end: shared.end,
    strokeWidth: 4,
  };
  const [through, outbound, inbound] = bundleLines([shared, leaves, arrives]);
  expect(subtract(through[1], through[0])).toEqual({
    x: expect.closeTo(vector(5, 30).x, 10),
    y: expect.closeTo(vector(5, 30).y, 10),
  });
  expect(subtract(outbound[1], outbound[0])).toEqual({
    x: expect.closeTo(through[1].x - through[0].x, 10),
    y: expect.closeTo(through[1].y - through[0].y, 10),
  });
  expect(subtract(through[2], through[3])).toEqual({
    x: expect.closeTo(vector(185, 30).x, 10),
    y: expect.closeTo(vector(185, 30).y, 10),
  });
  expect(subtract(inbound[2], inbound[3])).toEqual({
    x: expect.closeTo(through[2].x - through[3].x, 10),
    y: expect.closeTo(through[2].y - through[3].y, 10),
  });
  expect(dot(subtract(outbound[0], through[0]), vector(95, 1))).toBeCloseTo(4, 10);
  expect(dot(subtract(inbound[3], through[3]), vector(275, 1))).toBeCloseTo(4, 10);
  expect(outbound.slice(2)).toEqual(
    arcLineGeometry(leaves.start, leaves.end, null).cubic?.slice(2),
  );
  expect(inbound.slice(0, 2)).toEqual(
    arcLineGeometry(arrives.start, arrives.end, null).cubic?.slice(0, 2),
  );
});

it('sweeps across the angle seam and stops a cluster at 70 degrees', () => {
  const lines = [
    outgoing('a', 160, 2),
    outgoing('b', -175, 2),
    outgoing('c', -150, 2),
    outgoing('d', -125, 2),
  ];
  const [a, b, c, d] = bundleLines(lines);
  expect(
    [a, b, c].map(([start, control]) => dot(subtract(control, start), vector(185, 1))),
  ).toEqual([expect.closeTo(30, 10), expect.closeTo(30, 10), expect.closeTo(30, 10)]);
  expect(d).toEqual(arcLineGeometry(lines[3].start, lines[3].end, null).cubic);
});

it('leaves short chords out of a wide cluster and sizes the remaining trunk from its shortest member', () => {
  const lines = [
    outgoing('short', 0, 8, 39),
    outgoing('long', 10, 1, 120),
    outgoing('middle', 20, 1),
  ];
  const [short, ...rest] = bundleLines(lines);
  expect(short).toEqual(arcLineGeometry(lines[0].start, lines[0].end, null).cubic);
  expect(rest.map(([p0, p1]) => dot(subtract(p1, p0), vector(15, 1)))).toEqual([
    expect.closeTo(30, 10),
    expect.closeTo(30, 10),
  ]);
  expect(rest.map(([p0]) => dot(p0, vector(105, 1)))).toEqual([
    expect.closeTo(-0.5, 10),
    expect.closeTo(0.5, 10),
  ]);
});

it('groups coordinate anchors within half a pixel before the end gap', () => {
  const lines = [0.48, 0.51, 1.02].map((y, i) => ({
    ...outgoing(String(i), 0, 2),
    startAnchor: { x: 0, y },
    start: { x: 2.5, y },
    end: { x: 102.5, y },
  }));
  const [a, b, c] = bundleLines(lines);
  expect(a.slice(0, 2)).toEqual([
    { x: 2.5, y: -0.505 },
    { x: 32.5, y: -0.505 },
  ]);
  expect(b.slice(0, 2)).toEqual([
    { x: 2.5, y: 1.495 },
    { x: 32.5, y: 1.495 },
  ]);
  expect(c).toEqual(arcLineGeometry(lines[2].start, lines[2].end, null).cubic);
});

it('gives coincident flows the same slice order at both ends', () => {
  const lines = ['a', 'b'].map((key) => ({ ...outgoing(key, 0, 2), endAnchor: 'destination' }));
  expect(bundleLines(lines).map((cubic) => cubic.map(({ y }) => y))).toEqual([
    [
      expect.closeTo(-1, 10),
      expect.closeTo(-1, 10),
      expect.closeTo(-1, 10),
      expect.closeTo(-1, 10),
    ],
    [expect.closeTo(1, 10), expect.closeTo(1, 10), expect.closeTo(1, 10), expect.closeTo(1, 10)],
  ]);
});

it('splits a cluster when a removed short chord had connected distant angles', () => {
  const lines = [outgoing('low', 0, 2), outgoing('short', 30, 2, 20), outgoing('high', 60, 2)];
  expect(bundleLines(lines)).toEqual(
    lines.map(({ start, end }) => arcLineGeometry(start, end, null).cubic),
  );
});

it('assigns repeated coordinates to the same group when two anchors are in range', () => {
  const lines = [0.45, -0.04, -0.45, -0.04].map((x, i) => {
    const line = outgoing(String(i), [0, 10, 0, 20][i], 2);
    return {
      ...line,
      startAnchor: { x, y: 0 },
      start: { x, y: 0 },
      end: { x: x + line.end.x, y: line.end.y },
    };
  });
  const [a, b, singleton, d] = bundleLines(lines);
  const normal = vector(100, 1);
  expect([dot(subtract(b[0], a[0]), normal), dot(subtract(d[0], b[0]), normal)]).toEqual([
    expect.closeTo(2, 10),
    expect.closeTo(2, 10),
  ]);
  expect(singleton).toEqual(arcLineGeometry(lines[2].start, lines[2].end, null).cubic);
});

it('preserves the destination gap across the fan-in cross-section', () => {
  const lines = [0, 20, 40].map((angle, i) => ({
    ...outgoing(String(i), angle, 2),
    startAnchor: String(i),
    endAnchor: 'destination',
    start: vector(angle, 102.5),
    end: vector(angle, 2.5),
    gap: 2.5,
  }));
  const results = bundleLines(lines);
  const endpoints = results.map((cubic) => cubic[3]);
  const axes = endpoints.map((point) => dot(point, vector(20, 1)));
  expect(axes).toEqual(Array.from({ length: 3 }, () => expect.closeTo(2.5, 10)));
  expect(endpoints.map((point) => dot(point, vector(110, 1)))).toEqual([
    expect.closeTo(-2, 10),
    expect.closeTo(0, 10),
    expect.closeTo(2, 10),
  ]);
});

it('keeps each arrival on its own side of the destination in an uneven trunk', () => {
  const angles = [0, 1, 35, 70];
  const widths = [60, 1, 1, 38];
  const lines = angles.map((angle, i) => ({
    ...outgoing(String(i), angle, widths[i]),
    startAnchor: String(i),
    endAnchor: 'destination',
    start: vector(angle, 502.5),
    end: vector(angle, 2.5),
    gap: 2.5,
  }));
  const results = bundle(lines);
  expect(results.map(({ bundled }) => bundled)).toEqual([true, true, true, true]);
  for (const [i, { cubic }] of results.entries()) {
    const end = cubic[3];
    expect(dot(end, vector(angles[i], 1))).toBeGreaterThanOrEqual(-1e-9);
    expect(Math.hypot(end.x, end.y)).toBeGreaterThanOrEqual(2.5 - 1e-9);
  }
});

it('removes the shorter crossing member and rebuilds the surviving fan', () => {
  const lines = [
    outgoing('short', 0, 2, 50),
    outgoing('long', 1, 2, 200),
    outgoing('wide', 24, 2, 200),
  ];
  const [short, long, wide] = bundleLines(lines);
  expect(short).toEqual(arcLineGeometry(lines[0].start, lines[0].end, null).cubic);
  expect(subtract(long[1], long[0])).toEqual({
    x: expect.closeTo(vector(12.5, 60).x, 10),
    y: expect.closeTo(vector(12.5, 60).y, 10),
  });
  expect(dot(subtract(wide[0], long[0]), vector(102.5, 1))).toBeCloseTo(2, 10);
});

import { describe, expect, it } from 'vitest';
import { firstOutlineCrossing, flowShapeFromPath, type ScreenPoint } from '../line-geometry';

function outlines(shape: string): ScreenPoint[][] {
  return shape
    .split('Z')
    .filter((part) => part.trim())
    .map((part) => {
      const coordinates = part
        .trim()
        .split(/[ML\s]+/)
        .filter(Boolean)
        .map(Number);
      return Array.from({ length: coordinates.length / 2 }, (_, i) => ({
        x: coordinates[i * 2],
        y: coordinates[i * 2 + 1],
      }));
    });
}

const straight = 'M 0 0 L 100 0';
const section = (points: ScreenPoint[], x: number) =>
  points
    .filter((point) => point.x === x)
    .map((point) => point.y)
    .sort((a, b) => a - b);

it('tapers a straight flow from quarter width to a flat destination cap', () => {
  const { shape, head } = flowShapeFromPath(straight, { width: 8, arrow: false });
  const [outline] = outlines(shape);
  expect(shape).toMatch(/Z$/);
  expect(section(outline, 0)).toEqual([-1, 1]);
  expect(section(outline, 100)).toEqual([-4, 4]);
  expect(head).toBeUndefined();
});

it('joins an integrated arrow to the full-width body and flares on a short wide flow', () => {
  const long = flowShapeFromPath(straight, { width: 8, arrow: true });
  expect(long.head).toEqual([
    { x: 84, y: -6.8 },
    { x: 100, y: 0 },
    { x: 84, y: 6.8 },
  ]);
  expect(section(outlines(long.shape)[0], 84)).toEqual([-6.8, -4, 4, 6.8]);
  const short = flowShapeFromPath('M 0 0 L 10 0', { width: 8, arrow: true });
  expect(short.head).toEqual([
    { x: 6, y: -5.5 },
    { x: 10, y: 0 },
    { x: 6, y: 5.5 },
  ]);
  expect(section(outlines(short.shape)[0], 6)).toEqual([-5.5, -4, 4, 5.5]);
});

it('honors an explicit origin width and caps a flow shorter than an arrow', () => {
  const result = flowShapeFromPath('M0,0 Q3.5,0 7,0', { width: 2, startWidth: 1.5, arrow: true });
  const [outline] = outlines(result.shape);
  expect(section(outline, 0)).toEqual([-0.75, 0.75]);
  expect(section(outline, 7)).toEqual([-1, 1]);
  expect(result.head).toBeUndefined();
});

it('carries the taper over a split centerline and adds a head only to the last subpath', () => {
  const result = flowShapeFromPath('M 0 0 L 40 0 M 100 0 L 160 0', { width: 8, arrow: true });
  const [first, second] = outlines(result.shape);
  expect(result.shape).toMatch(/^M [^Z]+Z M [^Z]+Z$/);
  expect(section(first, 40)).toEqual([-2.43, 2.43]);
  expect(section(second, 100)).toEqual(section(first, 40));
  expect(section(second, 144)).toEqual([-6.8, -4, 4, 6.8]);
  expect(result.head).toEqual([
    { x: 144, y: -6.8 },
    { x: 160, y: 0 },
    { x: 144, y: 6.8 },
  ]);
});

function side(a: ScreenPoint, b: ScreenPoint, c: ScreenPoint): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function expectNoCrossings(outline: ScreenPoint[]) {
  const crossings = [];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    for (let j = i + 2; j < outline.length; j++) {
      if (i === 0 && j === outline.length - 1) continue;
      const c = outline[j];
      const d = outline[(j + 1) % outline.length];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) {
        crossings.push([a, b, c, d]);
      }
    }
  }
  expect(crossings).toEqual([]);
}

it('checks only nearby outline edges for fifty long unfolded arcs', () => {
  let reads = 0;
  for (let y = 0; y < 50; y++) {
    const path = `M 0 ${y} Q 300 ${y + 120} 600 ${y}`;
    const { shape, head } = flowShapeFromPath(path, { width: 8, arrow: true });
    expect(head?.[1]).toEqual({ x: 600, y });
    const [outline] = outlines(shape);
    const measured = outline.map(({ x, y }) => ({
      get x() {
        reads++;
        return x;
      },
      get y() {
        reads++;
        return y;
      },
    }));
    expect(firstOutlineCrossing(measured)).toBeUndefined();
  }
  // Count coordinate reads in the actual scan, independent of CPU speed and load.
  expect(reads).toBeLessThan(1_000_000);
});

it('drops crossing offset points from a tight cubic', () => {
  const { shape } = flowShapeFromPath('M 0 0 C 65 0 -25 12 35 12', { width: 20, arrow: false });
  const [outline] = outlines(shape);
  expect(outline.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
  expect(outline).toContainEqual({ x: 0, y: -2.5 });
  expect(outline).toContainEqual({ x: 35, y: 22 });
  expectNoCrossings(outline);
});

it('keeps the integrated head when a sharp turn crosses the body', () => {
  const options = { width: 8, arrow: true };
  const result = flowShapeFromPath('M 0 0 L 100 0 L 100 1 L 90 1', options);
  const head = [
    { x: 95, y: -6.8 },
    { x: 90, y: 1 },
    { x: 95, y: 6.8 },
  ];
  expect(result.head).toEqual(head);
  const [outline] = outlines(result.shape);
  expect(
    outline.slice(outline.findIndex(({ x, y }) => x === 95 && y === -6.8)).slice(0, 3),
  ).toEqual(head);
  expect(section(outline, 0)).toEqual([-1, 1]);
  expectNoCrossings(outline);
});

it('leaves room for a body on short destination fragments across a seam', () => {
  const heads = [15.99, 16, 16.01].map(
    (length) =>
      flowShapeFromPath(`M 0 0 L 100 0 M 200 0 L ${200 + length} 0`, { width: 8, arrow: true })
        .head,
  );
  expect(heads).toEqual([
    [
      { x: 209.59, y: -5.5 },
      { x: 215.99, y: 0 },
      { x: 209.59, y: 5.5 },
    ],
    [
      { x: 209.6, y: -5.5 },
      { x: 216, y: 0 },
      { x: 209.6, y: 5.5 },
    ],
    [
      { x: 209.61, y: -5.5 },
      { x: 216.01, y: 0 },
      { x: 209.61, y: 5.5 },
    ],
  ]);
});

it.each([
  ['zero width', straight, 0],
  ['NaN width', straight, NaN],
  ['negative width', straight, -2],
  ['infinite width', straight, Infinity],
  ['single point', 'M 3 4', 8],
  ['zero length', 'M 3 4 L 3 4', 8],
  ['coincident controls', 'M 3 4 C 3 4 3 4 3 4', 8],
  ['missing coordinate', 'M 0 0 L 100', 8],
  ['unsupported command', 'M 0 0 A 100 0', 8],
  ['non-finite coordinate', 'M 0 0 L 1e999 0', 8],
] as const)('returns an empty outline for %s', (_name, centerline, width) => {
  expect(flowShapeFromPath(centerline, { width, arrow: true })).toEqual({ shape: '' });
});

it('skips degenerate subpaths next to a drawable flow', () => {
  const options = { width: 8, arrow: true };
  expect(flowShapeFromPath(`M 2 3 ${straight} M 4 5 L 4 5`, options)).toEqual(
    flowShapeFromPath(straight, options),
  );
});

describe('flowShapeFromPath under camera zoom', () => {
  const line = 'M 0 0 L 200 0';
  const headSize = (head: { x: number; y: number }[] | undefined, k: number) => {
    if (!head) throw new Error('expected a head');
    const [left, tip, right] = head;
    return {
      length: (tip.x - (left.x + right.x) / 2) * k,
      halfWidth: (Math.abs(left.y - right.y) / 2) * k,
    };
  };

  it('keeps the head the same size on screen at any zoom', () => {
    const base = headSize(
      flowShapeFromPath(line, { width: 7, startWidth: 1.75, arrow: true }).head,
      1,
    );
    for (const k of [2, 4]) {
      const zoomed = headSize(
        flowShapeFromPath(line, { width: 7, startWidth: 1.75, arrow: true, scale: k }).head,
        k,
      );
      expect(zoomed.length).toBeCloseTo(base.length, 1);
      expect(zoomed.halfWidth).toBeCloseTo(base.halfWidth, 1);
    }
  });

  it('equals the unscaled shape at scale 1 and rejects a bad scale', () => {
    const options = { width: 7, startWidth: 1.75, arrow: true };
    expect(flowShapeFromPath(line, { ...options, scale: 1 })).toEqual(
      flowShapeFromPath(line, options),
    );
    expect(flowShapeFromPath(line, { ...options, scale: 0 }).shape).toBe('');
    expect(flowShapeFromPath(line, { ...options, scale: Number.NaN }).shape).toBe('');
  });

  it('retains a 2 px screen-space body at camera k=256', () => {
    const k = 256;
    const { shape } = flowShapeFromPath(line, { width: 2, arrow: false, scale: k });
    const [outline] = outlines(shape);
    const [top, bottom] = section(outline, 200);
    const screenWidth = (bottom - top) * k;
    expect(Math.abs(screenWidth - 2)).toBeLessThanOrEqual(0.05);
  });
});

/** Scatter callouts clear the rendered point in compiled layouts and edit previews. */
import type { ChartSpec, ResolvedAnnotation, TextAnnotation } from '@opendata-ai/openchart-core';
import { elementRef } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { createAnnotationEditContext, previewConnectorOffset } from '../edit-context';

const size = { width: 680, height: 440 };
const callout: TextAnnotation = {
  type: 'text',
  x: 5,
  y: 5,
  text: 'Middle',
  anchor: 'right',
  offset: { dx: 40 },
};
const scatter: ChartSpec = {
  mark: { type: 'point', size: 2 },
  data: [
    { x: 0, y: 0 },
    { x: 5, y: 5 },
    { x: 10, y: 10 },
  ],
  encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
  annotations: [callout],
};

function expectRing(note: ResolvedAnnotation, x: number, y: number, radius: number) {
  const { to } = note.label!.connector!;
  expect(Math.hypot(to.x - x, to.y - y)).toBeCloseTo(radius + 0.75 + 3, 6);
  expect(note.dot).toEqual({
    x: expect.closeTo(x, 6),
    y: expect.closeTo(y, 6),
    radius,
    stroke: '#85858a',
    fill: radius === 4 ? '#ffffff' : 'none',
    strokeWidth: 1.5,
  });
}

for (const axisTick of [12, 14]) {
  it.each([
    330, 360, 680,
  ])(`pulls the leader back from a size-encoded bubble at axisTick ${axisTick}, width %i`, (width) => {
    const layout = compileChart(
      {
        ...scatter,
        theme: { fonts: { sizes: { axisTick } } },
        encoding: {
          ...scatter.encoding,
          size: { field: 'x', type: 'quantitative', scale: { domain: [0, 5], range: [2, 12] } },
        },
      },
      { ...size, width },
    );
    const bubble = layout.marks.find((mark) => mark.type === 'point' && mark.data.x === 5);
    if (bubble?.type !== 'point') throw new Error('Missing middle bubble');
    expect(bubble.r).toBeCloseTo(12);
    expectRing(layout.annotations[0], bubble.cx, bubble.cy, 15.5);
  });
}

it.each([
  'straight',
  'curve',
  'drop-line',
] as const)('resizes the %s ring and pullback when a preview moves onto or off the point', (connector) => {
  const spec = (dx: number, dy: number): ChartSpec => ({
    ...scatter,
    annotations: [{ ...callout, connector, connectorOffset: { to: { dx, dy } } }],
  });
  const chart = spec(0, 0);
  const layout = compileChart(chart, size);
  const point = layout.marks.find((mark) => mark.type === 'point' && mark.data.x === 5);
  if (point?.type !== 'point') throw new Error('Missing middle point');
  const ref = elementRef.annotation(0);
  const ctx = createAnnotationEditContext(layout, chart);
  const boundary = previewConnectorOffset(ctx, ref, 'to', { dx: 0.5, dy: 0 });
  expectRing(boundary, point.cx + 0.5, point.cy, 5.5);
  expect(boundary).toEqual(compileChart(spec(0.5, 0), size).annotations[0]);
  const off = previewConnectorOffset(ctx, ref, 'to', { dx: 0.4, dy: 0.4 });
  expectRing(off, point.cx + 0.4, point.cy + 0.4, 4);
  const shifted = compileChart(spec(0.4, 0.4), size);
  expect(off).toEqual(shifted.annotations[0]);
  const back = previewConnectorOffset(
    createAnnotationEditContext(shifted, spec(0.4, 0.4)),
    ref,
    'to',
    { dx: -0.4, dy: -0.4 },
  );
  expectRing(back, point.cx, point.cy, 5.5);
  expect(back).toEqual(layout.annotations[0]);
});

it('preserves authored marker choices alongside a default scatter ring', () => {
  const custom = { radius: 8, fill: '#123456', stroke: '#765432', strokeWidth: 3 };
  const open = { radius: 4, fill: '#ffffff', stroke: '#85858a', strokeWidth: 1.5 };
  for (const [dot, expected] of [
    [true, open],
    [{}, open],
    [custom, custom],
    [false, undefined],
  ] as const) {
    const layout = compileChart(
      {
        ...scatter,
        annotations: [
          { ...callout, dot },
          { type: 'text', x: 0, y: 0, text: 'Start' },
        ],
      },
      size,
    );
    const note = layout.annotations[0];
    const { x, y } = note.label!.connector!.endpoint!;
    expect(note.dot).toEqual(expected && { x, y, ...expected });
  }
});

it('clears the largest of several concentric bubbles', () => {
  const layout = compileChart(
    {
      ...scatter,
      data: [...scatter.data.map((row) => ({ ...row, value: 1 })), { x: 5, y: 5, value: 4 }],
      encoding: {
        ...scatter.encoding,
        size: { field: 'value', type: 'quantitative', scale: { range: [2, 10] } },
      },
    },
    size,
  );
  const note = layout.annotations[0];
  const { x, y } = note.label!.connector!.endpoint!;
  expectRing(note, x, y, 13.5);
});

it('leaves a bar callout at the standard radius', () => {
  const layout = compileChart(
    {
      mark: 'bar',
      data: [
        { x: 'A', y: 0 },
        { x: 'B', y: 5 },
        { x: 'C', y: 10 },
      ],
      encoding: { ...scatter.encoding, x: { field: 'x', type: 'ordinal' } },
      annotations: [{ ...callout, x: 'B' }],
    },
    size,
  );
  const bar = layout.marks[1];
  if (bar.type !== 'rect') throw new Error('Missing middle bar');
  expectRing(layout.annotations[0], bar.x + bar.width / 2, bar.y, 4);
});

it('keeps the whole automatic arc clear of a bubble and omits a too-short remainder', () => {
  const bubble = (dx: number, dy: number) =>
    compileChart(
      {
        ...scatter,
        mark: { type: 'point', size: 12 },
        annotations: [{ ...callout, offset: { dx, dy } }],
      },
      size,
    ).annotations[0];

  const note = bubble(18, -4);
  const { x, y } = note.dot!;
  expectRing(note, x, y, 15.5);
  const { from, control, to, style } = note.label!.connector!;
  expect(style).toBe('curve');
  expect(control!.y).toBeCloseTo(from.y);
  for (let step = 0; step <= 50; step++) {
    const t = step / 50;
    const u = 1 - t;
    const px = u * u * from.x + 2 * u * t * control!.x + t * t * to.x;
    const py = u * u * from.y + 2 * u * t * control!.y + t * t * to.y;
    expect(Math.hypot(px - x, py - y)).toBeGreaterThanOrEqual(19.25 - 1e-6);
  }
  const short = bubble(0, 0);
  expect(short.dot).toEqual(note.dot);
  expect(short.label!.connector).toBeUndefined();
});

it('keeps the bubble leader continuous when a drag crosses the marker clearance', () => {
  const spec = {
    ...scatter,
    mark: { type: 'point' as const, size: 12 },
    annotations: [{ ...callout, offset: { dx: 38, dy: -14.7 } }],
  };
  const layout = compileChart(spec, size);
  const context = createAnnotationEditContext(layout, spec);
  const ref = elementRef.annotation(0);
  const start = layout.annotations[0].label!.connector!;
  const at = (distance: number) =>
    previewConnectorOffset(context, ref, 'to', {
      dx: 0,
      dy: start.from.y + distance - start.endpoint!.y,
    }).label!.connector!;
  const before = at(19.249);
  const after = at(19.251);
  expect(before.style).toBe('curve');
  expect(after.style).toBe('curve');
  expect(Math.hypot(before.to.x - after.to.x, before.to.y - after.to.y)).toBeLessThan(0.4);
});

/**
 * Shared map fixtures for the compileGeoMap suites: a three-state TopoJSON, the default frame
 * and the key layout sweep with its measured-ink helpers.
 */
import type { ContinuousLegendLayout, DesignDiagnostic, Rect } from '@opendata-ai/openchart-core';
import { expect } from 'vitest';

/**
 * Minimal valid TopoJSON with three US states (California 06, Texas 48, New York 36).
 * The identity transform marks the topology as quantized, so each arc is delta-encoded:
 * the first point is absolute and later points are deltas. Without a transform, TopoJSON
 * reads every position as absolute and each triangle would stretch past longitude 0.
 */
export const MINI_TOPO = {
  type: 'Topology',
  transform: { scale: [1, 1], translate: [0, 0] },
  objects: {
    states: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Polygon', id: '06', properties: { name: 'California' }, arcs: [[0]] },
        { type: 'Polygon', id: '48', properties: { name: 'Texas' }, arcs: [[1]] },
        { type: 'Polygon', id: '36', properties: { name: 'New York' }, arcs: [[2]] },
      ],
    },
  },
  arcs: [
    // California (approximate): (-122,37) -> (-118,34) -> (-121,36) -> (-122,37)
    [
      [-122, 37],
      [4, -3],
      [-3, 2],
      [-1, 1],
    ],
    // Texas (approximate): (-100,31) -> (-94,30) -> (-97,26) -> (-100,31)
    [
      [-100, 31],
      [6, -1],
      [-3, -4],
      [-3, 5],
    ],
    // New York (approximate): (-74,41) -> (-73,40) -> (-76,42) -> (-74,41)
    [
      [-74, 41],
      [1, -1],
      [-3, 2],
      [2, -1],
    ],
  ],
};

/** The frame most map compile cases use. */
export const DEFAULT_OPTIONS = { width: 600, height: 400 };

/** The layout sweep for key geometry: phone and desktop widths at the default and blog type sizes. */
export const KEY_LAYOUT_SWEEP = [330, 360, 680].flatMap((width) =>
  [12, 14].map((fontSize) => ({ width, fontSize })),
);

/** A fixed-advance measure, so tests can place every glyph run without a font. */
export const measureMonospace = (text: string, size: number) => ({
  width: text.length * size * 0.6,
  height: size,
});

/** Compile options for one sweep frame: axisTick and small both at `fontSize`. */
export function sweepOptions(
  width: number,
  fontSize: number,
  onDiagnostic: (diagnostic: DesignDiagnostic) => void,
) {
  return {
    width,
    height: 600,
    theme: { fonts: { sizes: { axisTick: fontSize, small: fontSize } } },
    measureText: measureMonospace,
    onDiagnostic,
  };
}

/** The box a measured text run covers, from its baseline up one font size. */
function textBox(text: string, x: number, baseline: number, fontSize: number, anchor?: string) {
  const width = measureMonospace(text, fontSize).width;
  const left = x - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0);
  return { x: left, y: baseline - fontSize, width, height: fontSize };
}

/**
 * Everything a continuous key draws, as the renderer places it: the caption and range rows,
 * the tick labels on `labelY + offsetY`, the class swatches (side range rows when present,
 * else the bins along the bar) and the midpoint label, which is drawn over the bar on purpose.
 */
export function continuousKeyInk(key: ContinuousLegendLayout): {
  text: Rect[];
  swatches: Rect[];
  midpoint: Rect[];
} {
  const rowBox = (row: NonNullable<ContinuousLegendLayout['textRows']>[number]) =>
    textBox(row.text, row.x, row.y, row.style.fontSize, row.anchor);
  const rows = key.textRows ?? [];
  return {
    text: [
      ...rows.filter((row) => row.role !== 'midpoint').map(rowBox),
      ...key.ticks.map((tick) =>
        textBox(
          tick.label,
          tick.x,
          key.labelY + (tick.offsetY ?? 0),
          key.labelStyle.fontSize,
          tick.anchor,
        ),
      ),
    ],
    swatches: key.rangeEntries
      ? key.rangeEntries.map((entry) => entry.bounds)
      : key.bins.map((bin) => ({
          x: bin.x,
          y: key.bar.y,
          width: bin.width,
          height: key.bar.height,
        })),
    midpoint: rows.filter((row) => row.role === 'midpoint').map(rowBox),
  };
}

/** Area shared by two rectangles; zero when they only touch. */
export function overlapArea(a: Rect, b: Rect): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, width) * Math.max(0, height);
}

/** Every box lies inside `bounds` (to a hundredth of a pixel). Callers pin how many boxes. */
export function expectInside(boxes: Rect[], bounds: Rect): void {
  for (const box of boxes) {
    expect(box.x).toBeGreaterThanOrEqual(bounds.x - 0.01);
    expect(box.y).toBeGreaterThanOrEqual(bounds.y - 0.01);
    expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width + 0.01);
    expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height + 0.01);
  }
}

/** No two boxes share any area beyond floating-point noise along a shared edge. */
export function expectDisjoint(boxes: Rect[]): void {
  expect(boxes.length).toBeGreaterThan(1);
  for (const [index, box] of boxes.entries())
    for (const other of boxes.slice(index + 1)) expect(overlapArea(box, other)).toBeCloseTo(0, 6);
}

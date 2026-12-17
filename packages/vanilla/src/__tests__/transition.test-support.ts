/**
 * Shared fixtures for the data-update transition suites: animated chart specs,
 * a manual requestAnimationFrame queue, and the round-trip comparison against a
 * fresh render of the destination layout.
 */

import type { ChartLayout, ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { expect, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { renderChartSVG } from '../svg-renderer';
import { runTransition } from '../transition';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a column chart spec with animation enabled. `xField` swaps the category
 * field and `mark` redraws the same encoding as a line or area, for the gate cases.
 */
export function columnSpec(
  data: Array<{ category: string; value: number }>,
  mark: 'bar' | 'line' | 'area' = 'bar',
  xField = 'category',
): ChartSpec {
  const encoding = {
    x: { field: xField, type: 'nominal' as const },
    y: { field: 'value', type: 'quantitative' as const },
  };
  // One branch per mark so each literal narrows to its own ChartSpec member.
  if (mark === 'line') return { animation: true, mark, data, encoding };
  if (mark === 'area') return { animation: true, mark, data, encoding };
  return { animation: true, mark, data, encoding };
}

/** Override the data-update mark cap on a spec. */
export function withMaxMarks(spec: ChartSpec, maxMarks: number): ChartSpec {
  return { ...spec, animation: { update: { maxMarks } } };
}

/** Build a stacked column chart spec with cornerRadius. */
export function stackedColumnSpec(
  data: Array<{ category: string; value: number; group: string }>,
): ChartSpec {
  return {
    animation: true,
    mark: { type: 'bar', cornerRadius: 4 },
    data,
    encoding: {
      x: { field: 'category', type: 'nominal' },
      y: { field: 'value', type: 'quantitative' },
      color: { field: 'group', type: 'nominal' },
    },
  };
}

/** Compile a spec to layout. */
export function compile(spec: ChartSpec, width = 600, height = 400): ChartLayout {
  return compileChart(spec, { width, height });
}

/** Compile and render to SVG, returning both. */
export function compileAndRender(spec: ChartSpec, width = 600, height = 400) {
  const container = createContainer(width, height);
  const layout = compile(spec, width, height);
  const svg = renderChartSVG(layout, container);
  return { svg: svg as SVGSVGElement, container, layout };
}

/** Base gate args that pass all checks. */
export function passingGateArgs(
  prevSpec: ChartSpec,
  nextSpec: ChartSpec,
  width = 600,
  height = 400,
) {
  return {
    prevLayout: compile(prevSpec, width, height),
    nextLayout: compile(nextSpec, width, height),
    prevSpec,
    nextSpec,
    isFirstRender: false,
    entranceInFlight: false,
  };
}

export const DATA_A = [
  { category: 'Q1', value: 100 },
  { category: 'Q2', value: 200 },
  { category: 'Q3', value: 150 },
];

export const DATA_B = [
  { category: 'Q1', value: 150 },
  { category: 'Q2', value: 180 },
  { category: 'Q3', value: 220 },
];

export const DATA_C = [
  { category: 'Q1', value: 100 },
  { category: 'Q2', value: 200 },
  { category: 'Q3', value: 150 },
  { category: 'Q4', value: 250 },
];

export const DATA_REMOVE = [
  { category: 'Q1', value: 100 },
  { category: 'Q2', value: 200 },
];

// ---------------------------------------------------------------------------
// rAF mock
// ---------------------------------------------------------------------------

export let rafCallbacks: Map<number, FrameRequestCallback>;
let nextRafId: number;

export function setupRafMock() {
  rafCallbacks = new Map();
  nextRafId = 1;

  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
    const id = nextRafId++;
    rafCallbacks.set(id, cb);
    return id;
  });

  vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
    rafCallbacks.delete(id);
  });
}

/** Pump all pending rAF callbacks at the given timestamp. */
export function pumpRaf(timestamp: number) {
  const cbs = Array.from(rafCallbacks.entries());
  rafCallbacks.clear();
  for (const [, cb] of cbs) {
    cb(timestamp);
  }
}

/** Run rAF loop to completion by advancing past total duration. */
export function runToCompletion(totalMs = 2000) {
  // First pump at t=0 to set startTime
  pumpRaf(0);
  // Then pump way past the end
  pumpRaf(totalMs);
}
/**
 * Extract rect geometry from all .oc-mark-rect elements in an SVG,
 * keyed by data-key. Returns a map of key -> {x, y, width, height}.
 * This tests that the transition snaps geometry to final values matching
 * a fresh render from the same layout.
 */
export function extractRectGeometry(
  svg: SVGElement,
): Map<string, { x: string; y: string; w: string; h: string }> {
  const result = new Map<string, { x: string; y: string; w: string; h: string }>();
  const groups = svg.querySelectorAll('.oc-mark-rect[data-key]');
  for (const g of groups) {
    const key = g.getAttribute('data-key')!;
    const rect = g.querySelector('rect');
    const path = g.querySelector('path');
    if (rect) {
      result.set(key, {
        x: rect.getAttribute('x') ?? '',
        y: rect.getAttribute('y') ?? '',
        w: rect.getAttribute('width') ?? '',
        h: rect.getAttribute('height') ?? '',
      });
    } else if (path) {
      // For path-based rects (cornerRadiusSides), store the d attribute
      result.set(key, {
        x: 'path',
        y: 'path',
        w: 'path',
        h: path.getAttribute('d') ?? '',
      });
    }
  }
  return result;
}

/**
 * Run a round-trip test: render specB's layout, run transition from layoutA,
 * pump to completion, then compare rect geometry against a fresh render of specB.
 *
 * The transition runs on an SVG already rendered from nextLayout (as mount.ts
 * does), so after completion the geometry should match a fresh render exactly.
 */
export function assertRoundTrip(specA: ChartSpec, specB: ChartSpec) {
  const layoutA = compile(specA);
  const layoutB = compile(specB);

  // Render from specB's layout (as mount.ts render() does)
  const container = createContainer();
  const svg = renderChartSVG(layoutB, container) as SVGSVGElement;

  runTransition({
    svg,
    prevLayout: layoutA,
    nextLayout: layoutB,
    animation: layoutB.animation!,
    onComplete: () => {},
  });

  runToCompletion();

  // Extract geometry after transition
  const transitioned = extractRectGeometry(svg);

  // Fresh render of specB for comparison
  const { svg: freshSvg } = compileAndRender(specB);
  const fresh = extractRectGeometry(freshSvg);

  // Same set of keys
  expect([...transitioned.keys()].sort()).toEqual([...fresh.keys()].sort());

  // Same geometry per key
  for (const [key, tGeom] of transitioned) {
    const fGeom = fresh.get(key);
    expect(fGeom).toBeDefined();
    expect(tGeom).toEqual(fGeom);
  }

  // No ghost elements remain
  expect(svg.querySelectorAll('.oc-ghost').length).toBe(0);
}
/**
 * Disable the entrance phase so update() can actually transition. With
 * `animation: true`, createChart() arms an entrance-cleanup timer (a real
 * ~1.2s setTimeout) and any update() inside that window fails canTransition
 * gate 5 (entranceInFlight) -- the createChart-based tests below would
 * silently exercise only the instant-swap path.
 */
export function noEnter(spec: ChartSpec): ChartSpec {
  return { ...spec, animation: { enter: false } };
}

/**
 * Never tween opacity on an updated mark: a point the renderer hid (endpoint
 * marker suppression sets opacity="0") moves with the update but stays hidden
 * mid-flight and after, while its visible neighbour never gains an opacity.
 */
export function expectSuppressedPointStaysHidden(from: ChartSpec, to: ChartSpec): void {
  const layoutA = compile(from);
  const layoutB = compile(to);
  const svg = renderChartSVG(layoutB, createContainer()) as SVGSVGElement;
  // Endpoint markers sit on the last point, which moves in these updates.
  const points = [...svg.querySelectorAll<SVGCircleElement>('circle.oc-mark-point[data-key]')];
  expect(points.length).toBeGreaterThan(1);
  const hidden = points[points.length - 1];
  const shown = points[0];
  hidden.setAttribute('opacity', '0');
  const finalCy = hidden.getAttribute('cy');
  const opacity = (el: SVGElement) => [el.getAttribute('opacity'), el.style.opacity];

  runTransition({
    svg,
    prevLayout: layoutA,
    nextLayout: layoutB,
    animation: layoutB.animation!,
    onComplete: () => {},
  });
  // The point does take part: it starts from its previous position.
  expect(hidden.getAttribute('cy')).not.toBe(finalCy);

  pumpRaf(0);
  pumpRaf(250);
  expect(opacity(hidden)).toEqual(['0', '']);
  expect(opacity(shown)).toEqual([null, '']);
  runToCompletion();
  expect(hidden.getAttribute('cy')).toBe(finalCy);
  expect(opacity(hidden)).toEqual(['0', '']);
  expect(opacity(shown)).toEqual([null, '']);
}

/** Build a line chart spec with animation enabled. */
export function lineSpec(data: Array<{ month: string; value: number }>): ChartSpec {
  return {
    animation: true,
    mark: 'line',
    data,
    encoding: {
      x: { field: 'month', type: 'ordinal' },
      y: { field: 'value', type: 'quantitative' },
    },
  };
}

/** Build an area chart spec with animation enabled. */
export function areaSpec(data: Array<{ month: string; value: number }>): ChartSpec {
  return {
    animation: true,
    mark: 'area',
    data,
    encoding: {
      x: { field: 'month', type: 'ordinal' },
      y: { field: 'value', type: 'quantitative' },
    },
  };
}

export const LINE_DATA_A = [
  { month: 'Jan', value: 100 },
  { month: 'Feb', value: 200 },
  { month: 'Mar', value: 150 },
];

export const LINE_DATA_B = [
  { month: 'Jan', value: 150 },
  { month: 'Feb', value: 180 },
  { month: 'Mar', value: 220 },
];

export const LINE_DATA_APPEND = [
  { month: 'Jan', value: 100 },
  { month: 'Feb', value: 200 },
  { month: 'Mar', value: 150 },
  { month: 'Apr', value: 250 },
];

export const LINE_DATA_REMOVE = [
  { month: 'Jan', value: 100 },
  { month: 'Feb', value: 200 },
];

/**
 * Extract path d attributes from line/area mark elements.
 */
export function extractPathD(svg: SVGElement, markClass: string): Map<string, string> {
  const result = new Map<string, string>();
  const groups = svg.querySelectorAll(`.${markClass}[data-key]`);
  for (const g of groups) {
    const key = g.getAttribute('data-key')!;
    const path = g.querySelector('path');
    if (path) {
      result.set(key, path.getAttribute('d') ?? '');
    }
  }
  return result;
}

/**
 * Run a round-trip test for line/area charts.
 */
export function assertLineAreaRoundTrip(specA: ChartSpec, specB: ChartSpec, markClass: string) {
  const layoutA = compile(specA);
  const layoutB = compile(specB);

  const container = createContainer();
  const svg = renderChartSVG(layoutB, container) as SVGSVGElement;

  runTransition({
    svg,
    prevLayout: layoutA,
    nextLayout: layoutB,
    animation: layoutB.animation!,
    onComplete: () => {},
  });

  runToCompletion();

  // Extract paths after transition
  const transitioned = extractPathD(svg, markClass);

  // Fresh render for comparison
  const { svg: freshSvg } = compileAndRender(specB);
  const fresh = extractPathD(freshSvg, markClass);

  // Same set of keys
  expect([...transitioned.keys()].sort()).toEqual([...fresh.keys()].sort());

  // Same path d per key (round-trip invariant)
  for (const [key, tPath] of transitioned) {
    const fPath = fresh.get(key);
    expect(fPath).toBeDefined();
    expect(tPath).toBe(fPath);
  }

  // No ghost elements remain
  expect(svg.querySelectorAll('.oc-ghost').length).toBe(0);
}

export const DATA_D = [
  { category: 'Q1', value: 300 },
  { category: 'Q2', value: 100 },
  { category: 'Q3', value: 250 },
];

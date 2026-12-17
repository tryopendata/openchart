/**
 * An update that interrupts SVG points still fading in or moving carries each
 * point on from where it was drawn: survivors finish their fade, and removed
 * points fade out from their drawn place and opacity. (Canvas points:
 * `canvas-transition.test.ts`.)
 */

import type { ChartLayout, ChartSpec, PointMark } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createContainer } from '../../__test-fixtures__/dom';
import { pumpRaf, setupRafMock } from '../../__tests__/transition.test-support';
import { createChart } from '../../mount';

beforeEach(() => {
  setupRafMock();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

/**
 * A keyed scatter well under the canvas threshold, so it renders as SVG.
 * `sized` maps a shifting field to radius, so points also grow and shrink.
 */
function scatter(ids: number[], shift: number, sized = false): ChartSpec {
  return {
    // Entrance off so the update gate admits the updates under test.
    animation: { enter: false, update: true },
    mark: { type: 'point' },
    data: ids.map((i) => ({
      id: `p${i}`,
      x: i % 200,
      y: (i * 7 + shift) % 100,
      s: ((i * 13 + shift) % 40) + 1,
    })),
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
      key: { field: 'id', type: 'nominal' },
      ...(sized ? { size: { field: 's', type: 'quantitative' as const } } : {}),
    },
  };
}

/** p300..p349 open in the first update; p100 is there throughout. */
const OPENING = range(300, 350).map((i) => `p${i}`);
const SURVIVOR = 'p100';

function opacities(container: HTMLElement, keys: string[]): Set<string> {
  return new Set(
    keys.map((key) => {
      const el = container.querySelector(`circle[data-key="${key}"]`) as SVGElement | null;
      expect(el).not.toBeNull();
      return el!.style.opacity;
    }),
  );
}

/** Mount 300 points and start the update that opens 50 more, run to `atMs`. */
function runFirstUpdateTo(atMs: number, sized = false) {
  const container = createContainer(600, 400);
  const chart = createChart(container, scatter(range(0, 300), 0, sized));
  // Destroyed even when a check below fails, so no transition outlives the test.
  onTestFinished(() => chart.destroy());
  expect(container.querySelector('canvas')).toBeNull();
  chart.update(scatter(range(50, 350), 33, sized));
  pumpRaf(0);
  pumpRaf(atMs);
  return { container, chart };
}

/** Interrupt the first update at `atMs` with one that keeps every point. */
function interruptedAt(atMs: number) {
  const { container, chart } = runFirstUpdateTo(atMs);
  const [drawn, ...others] = opacities(container, OPENING);
  expect(others).toEqual([]);
  expect(opacities(container, [SURVIVOR])).toEqual(new Set(['']));
  const handle = chart.beginManualUpdate(scatter(range(50, 350), 66));
  expect(handle).not.toBeNull();
  return { container, handle: handle!, drawn };
}

describe('interrupting svg points mid fade-in', () => {
  it('keeps points that had not started fading invisible, then fades them in', () => {
    // 300ms is before the first update's enter delay (120ms exit hold + 200ms).
    const { container, handle, drawn } = interruptedAt(300);
    expect(drawn).toBe('0');
    expect(opacities(container, OPENING)).toEqual(new Set(['0']));

    handle.step(250);
    const [mid, ...others] = opacities(container, OPENING);
    expect(others).toEqual([]);
    expect(Number(mid)).toBeGreaterThan(0.01);
    expect(Number(mid)).toBeLessThan(0.99);
    // Points that were never fading keep the renderer's opacity untouched.
    expect(opacities(container, [SURVIVOR])).toEqual(new Set(['']));

    handle.step(5000);
    expect(opacities(container, OPENING)).toEqual(new Set(['1']));
  });

  it('continues a half-finished fade from the opacity it was drawn at', () => {
    const { container, handle, drawn } = interruptedAt(470);
    const partial = Number(drawn);
    expect(partial).toBeGreaterThan(0.01);
    expect(partial).toBeLessThan(0.99);
    const [rewound, ...others] = opacities(container, OPENING);
    expect(others).toEqual([]);
    expect(Number(rewound)).toBeCloseTo(partial, 9);

    handle.step(250);
    const [mid] = opacities(container, OPENING);
    expect(Number(mid)).toBeGreaterThan(partial);
    expect(Number(mid)).toBeLessThan(0.99);
    expect(opacities(container, [SURVIVOR])).toEqual(new Set(['']));

    handle.step(5000);
    expect(opacities(container, OPENING)).toEqual(new Set(['1']));
  });
});

/** A circle as drawn: center, radius and opacity (an unset opacity is full). */
interface Drawn {
  cx: number;
  cy: number;
  r: number;
  opacity: number;
}

function drawnState(el: Element): Drawn {
  const { opacity } = (el as SVGElement).style;
  return {
    cx: Number(el.getAttribute('cx')),
    cy: Number(el.getAttribute('cy')),
    r: Number(el.getAttribute('r')),
    opacity: opacity === '' ? 1 : Number(opacity),
  };
}

const ghostStates = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('circle.oc-ghost'), drawnState);

const withoutOpacity = ({ cx, cy, r }: Drawn) => ({ cx, cy, r });

/** p50..p59 survive the first update (moving and resizing); the second removes them. */
const MOVING_OUT = range(50, 60).map((i) => `p${i}`);
/** p340..p349 open in the first update; the second removes them mid fade-in. */
const OPENING_OUT = range(340, 350).map((i) => `p${i}`);

/**
 * Run the first update to `atMs`, then interrupt it with one that removes
 * MOVING_OUT and OPENING_OUT, both listed in the first update's mark order.
 */
function interruptWithRemovals(atMs: number) {
  const { container, chart } = runFirstUpdateTo(atMs, true);
  const firstTarget = new Map(
    chart.layout.marks
      .filter((m): m is PointMark => m.type === 'point')
      .map((m) => [m.key as string, m]),
  );
  const drawn = [...MOVING_OUT, ...OPENING_OUT].map((key) => {
    const el = container.querySelector(`circle[data-key="${key}"]`);
    expect(el).not.toBeNull();
    return drawnState(el!);
  });
  const handle = chart.beginManualUpdate(scatter(range(60, 340), 66, true));
  expect(handle).not.toBeNull();
  // The removed keys left the live set; only their ghosts remain.
  expect(container.querySelectorAll('circle.oc-mark-point[data-key]')).toHaveLength(280);
  return { container, chart, handle: handle!, drawn, firstTarget };
}

/** The removed movers were drawn partway, not where the first update would land them. */
function expectMidMove(drawn: Drawn[], firstTarget: Map<string, PointMark>) {
  MOVING_OUT.forEach((key, i) => {
    const target = firstTarget.get(key)!;
    expect(drawn[i].opacity).toBe(1);
    expect(Math.abs(drawn[i].cy - target.cy) + Math.abs(drawn[i].r - target.r)).toBeGreaterThan(
      0.5,
    );
  });
}

/** Every ghost faded by the same share of the opacity it started from. */
function expectShareFaded(mid: Drawn[], start: Drawn[]): number {
  const shares = new Set(
    start.flatMap((s, i) => (s.opacity > 0 ? [(mid[i].opacity / s.opacity).toFixed(9)] : [])),
  );
  expect(shares.size).toBe(1);
  const share = Number([...shares][0]);
  expect(share).toBeGreaterThan(0.01);
  expect(share).toBeLessThan(0.99);
  return share;
}

function expectSettled(container: HTMLElement, layout: ChartLayout) {
  expect(ghostStates(container)).toEqual([]);
  const live = container.querySelectorAll('circle.oc-mark-point[data-key]');
  expect(live).toHaveLength(layout.marks.filter((m) => m.type === 'point').length);
  for (const el of live) expect(['', '1']).toContain((el as SVGElement).style.opacity);
}

describe('removing svg points mid transition', () => {
  it('fades removed points out from where they were drawn, invisible ones staying invisible', () => {
    // 300ms: the movers are partway along, the opening points not yet fading.
    const { container, chart, handle, drawn, firstTarget } = interruptWithRemovals(300);
    expectMidMove(drawn, firstTarget);
    expect(drawn.slice(MOVING_OUT.length).map((d) => d.opacity)).toEqual(OPENING_OUT.map(() => 0));
    expect(ghostStates(container)).toEqual(drawn);

    // The exit fade holds each ghost in place and never lifts an invisible one.
    handle.step(60);
    const mid = ghostStates(container);
    expect(mid.map(withoutOpacity)).toEqual(drawn.map(withoutOpacity));
    expectShareFaded(mid, drawn);
    expect(mid.slice(MOVING_OUT.length).map((d) => d.opacity)).toEqual(OPENING_OUT.map(() => 0));

    handle.step(5000);
    expectSettled(container, chart.layout);
  });

  it('fades a point removed mid fade-in out from the opacity it was drawn at', () => {
    const { container, chart, handle, drawn, firstTarget } = interruptWithRemovals(470);
    expectMidMove(drawn, firstTarget);
    const opening = new Set(drawn.slice(MOVING_OUT.length).map((d) => d.opacity));
    expect(opening.size).toBe(1);
    const [partial] = opening;
    expect(partial).toBeGreaterThan(0.01);
    expect(partial).toBeLessThan(0.99);
    expect(ghostStates(container)).toEqual(drawn);

    handle.step(60);
    const mid = ghostStates(container);
    expect(mid.map(withoutOpacity)).toEqual(drawn.map(withoutOpacity));
    expectShareFaded(mid, drawn);

    handle.step(5000);
    expectSettled(container, chart.layout);
  });
});

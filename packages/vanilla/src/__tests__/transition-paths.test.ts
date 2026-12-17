/**
 * Line and area morphs: point-array normalization, the path round-trip against a
 * fresh render, area fill opacity through gradient and paint changes, suppressed
 * points that must stay hidden, and sparkline updates.
 */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { normalizePointArrays } from '../transition';
import {
  areaSpec,
  assertLineAreaRoundTrip,
  expectSuppressedPointStaysHidden,
  LINE_DATA_A,
  LINE_DATA_APPEND,
  LINE_DATA_B,
  LINE_DATA_REMOVE,
  lineSpec,
  pumpRaf,
  setupRafMock,
} from './transition.test-support';

// ---------------------------------------------------------------------------
// Cleanup
// ---------------------------------------------------------------------------

beforeEach(() => {
  setupRafMock();
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Line/area morph: normalizePointArrays
// ---------------------------------------------------------------------------

describe('normalizePointArrays', () => {
  it('append: inserted point from equals prev tail position', () => {
    const prevPts = [
      { x: 0, y: 100 },
      { x: 50, y: 80 },
      { x: 100, y: 60 },
    ];
    const nextPts = [
      { x: 0, y: 100 },
      { x: 50, y: 80 },
      { x: 100, y: 60 },
      { x: 150, y: 40 },
    ];
    const prevKeys = ['a', 'b', 'c'];
    const nextKeys = ['a', 'b', 'c', 'd'];

    const [fromPts, toPts] = normalizePointArrays(prevPts, nextPts, prevKeys, nextKeys);

    // Both arrays should have 4 points
    expect(fromPts.length).toBe(4);
    expect(toPts.length).toBe(4);

    // The inserted point (d) should start from the prev tail (c's prev position)
    // because it's at the tail end with only one neighbor before it
    expect(fromPts[3].x).toBe(100);
    expect(fromPts[3].y).toBe(60);

    // The "to" for the inserted point should be its next position
    expect(toPts[3].x).toBe(150);
    expect(toPts[3].y).toBe(40);
  });

  it('remove middle: removed point to sits between surviving neighbors', () => {
    const prevPts = [
      { x: 0, y: 100 },
      { x: 50, y: 80 },
      { x: 100, y: 60 },
    ];
    const nextPts = [
      { x: 0, y: 90 },
      { x: 100, y: 50 },
    ];
    const prevKeys = ['a', 'b', 'c'];
    const nextKeys = ['a', 'c'];

    const [fromPts, toPts] = normalizePointArrays(prevPts, nextPts, prevKeys, nextKeys);

    expect(fromPts.length).toBe(3);
    expect(toPts.length).toBe(3);

    // Removed point 'b' (index 1 in merged) should collapse to midpoint
    // between neighbors 'a' (next: {0,90}) and 'c' (next: {100,50})
    // t = (50 - 0)/(100 - 0) = 0.5 in prev x, so in next space:
    // lerp({0,90}, {100,50}, 0.5) = {50, 70}
    expect(toPts[1].x).toBe(50);
    expect(toPts[1].y).toBe(70);
  });

  it('full replacement (zero survivors): returns arrays as-is for crossfade', () => {
    const prevPts = [
      { x: 0, y: 100 },
      { x: 50, y: 80 },
    ];
    const nextPts = [
      { x: 10, y: 90 },
      { x: 60, y: 70 },
      { x: 110, y: 50 },
    ];
    const prevKeys = ['a', 'b'];
    const nextKeys = ['x', 'y', 'z'];

    const [fromPts, toPts] = normalizePointArrays(prevPts, nextPts, prevKeys, nextKeys);

    // Zero survivors: arrays returned as-is
    expect(fromPts).toEqual(prevPts);
    expect(toPts).toEqual(nextPts);
  });

  it('value-only change: same keys produce 1:1 mapping', () => {
    const prevPts = [
      { x: 0, y: 100 },
      { x: 50, y: 80 },
      { x: 100, y: 60 },
    ];
    const nextPts = [
      { x: 0, y: 90 },
      { x: 50, y: 70 },
      { x: 100, y: 50 },
    ];
    const keys = ['a', 'b', 'c'];

    const [fromPts, toPts] = normalizePointArrays(prevPts, nextPts, keys, keys);

    expect(fromPts).toEqual(prevPts);
    expect(toPts).toEqual(nextPts);
  });

  it('insert at head: from position equals nearest surviving endpoint', () => {
    const prevPts = [
      { x: 50, y: 80 },
      { x: 100, y: 60 },
    ];
    const nextPts = [
      { x: 0, y: 100 },
      { x: 50, y: 80 },
      { x: 100, y: 60 },
    ];
    const prevKeys = ['b', 'c'];
    const nextKeys = ['a', 'b', 'c'];

    const [fromPts] = normalizePointArrays(prevPts, nextPts, prevKeys, nextKeys);

    expect(fromPts.length).toBe(3);
    // Inserted at head: from = nearest surviving start = b's prev position
    expect(fromPts[0].x).toBe(50);
    expect(fromPts[0].y).toBe(80);
  });
});

// ---------------------------------------------------------------------------
// Line chart round-trip invariant
// ---------------------------------------------------------------------------

describe('line chart round-trip invariant', () => {
  it('value-only change: path matches fresh render', () => {
    assertLineAreaRoundTrip(lineSpec(LINE_DATA_A), lineSpec(LINE_DATA_B), 'oc-mark-line');
  });

  it('append point: path matches fresh render', () => {
    assertLineAreaRoundTrip(lineSpec(LINE_DATA_A), lineSpec(LINE_DATA_APPEND), 'oc-mark-line');
  });

  it('remove point: path matches fresh render', () => {
    assertLineAreaRoundTrip(lineSpec(LINE_DATA_A), lineSpec(LINE_DATA_REMOVE), 'oc-mark-line');
  });
});

describe('area chart round-trip invariant', () => {
  it('value-only change: path matches fresh render', () => {
    assertLineAreaRoundTrip(areaSpec(LINE_DATA_A), areaSpec(LINE_DATA_B), 'oc-mark-area');
  });

  it('append point: path matches fresh render', () => {
    assertLineAreaRoundTrip(areaSpec(LINE_DATA_A), areaSpec(LINE_DATA_APPEND), 'oc-mark-area');
  });

  it('remove point: path matches fresh render', () => {
    assertLineAreaRoundTrip(areaSpec(LINE_DATA_A), areaSpec(LINE_DATA_REMOVE), 'oc-mark-area');
  });
});

describe('area fill opacity transitions', () => {
  const flat = '#637282';
  const paintRef = 'url(#area-test-gradient)';
  const overlap = (data: typeof LINE_DATA_A, fill?: string, fillOpacity?: number): ChartSpec => ({
    mark: { type: 'area', fill, fillOpacity },
    data,
    encoding: {
      x: { field: 'month', type: 'ordinal' },
      y: { field: 'value', type: 'quantitative', stack: false },
    },
    animation: { enter: false, update: { duration: 400, ease: 'smooth' } },
  });

  const fillPath = (container: Element) => container.querySelector('.oc-mark-area[data-key] path');
  const opacityOf = (path: Element | null) => Number(path?.getAttribute('fill-opacity') ?? NaN);

  it.each([
    { name: 'gradient to translucent color', from: undefined, to: flat, opacity: 0.12 },
    { name: 'gradient to transparent color', from: undefined, to: flat, opacity: 0 },
    { name: 'paint URL to translucent color', from: paintRef, to: flat, opacity: 0.12 },
    { name: 'translucent color to gradient', from: flat, to: undefined, opacity: 1 },
    { name: 'gradient to translucent paint URL', from: undefined, to: paintRef, opacity: 0.12 },
  ])('uses the destination opacity throughout a $name transition', ({ from, to, opacity }) => {
    const container = createContainer();
    const chart = createChart(
      container,
      overlap(LINE_DATA_A, from, from === flat ? 0.12 : from === paintRef ? 1 : undefined),
      { autoResize: false },
    );
    try {
      const initialOpacity = from === flat ? 0.12 : 1;
      expect(fillPath(container)?.getAttribute('fill')).toMatch(from ?? /^url\(#.+\)$/);
      expect(opacityOf(fillPath(container))).toBe(initialOpacity);
      const transition = chart.beginManualUpdate(
        overlap(LINE_DATA_B, to, to === undefined ? undefined : opacity),
      );
      expect(transition?.running).toBe(true);
      for (const elapsed of [0, 40, 100, 200, 300, 399, 400]) {
        transition?.step(elapsed);
        const path = fillPath(container);
        expect(path?.getAttribute('fill')).toMatch(to ?? /^url\(#.+\)$/);
        expect(opacityOf(path), `opacity at ${elapsed}ms`).toBe(opacity);
      }
    } finally {
      chart.destroy();
    }
  });

  it('continues to tween a flat area fill from translucent to transparent', () => {
    const container = createContainer();
    const chart = createChart(container, overlap(LINE_DATA_A, flat, 0.12), {
      autoResize: false,
    });
    try {
      chart.update(overlap(LINE_DATA_B, flat, 0));
      expect(opacityOf(fillPath(container))).toBe(0.12);
      pumpRaf(0);
      pumpRaf(100);
      const early = opacityOf(fillPath(container));
      pumpRaf(300);
      const late = opacityOf(fillPath(container));
      expect(early).toBeLessThan(0.12);
      expect(early).toBeGreaterThan(late);
      expect(late).toBeGreaterThan(0);
      pumpRaf(400);
      expect(opacityOf(fillPath(container))).toBe(0);
    } finally {
      chart.destroy();
    }
  });

  it('keeps the interrupted area gradient intact while the transparent destination fades in', () => {
    const container = createContainer();
    const chart = createChart(container, overlap(LINE_DATA_A), { autoResize: false });
    try {
      const initial = chart.beginManualUpdate(overlap(LINE_DATA_B));
      expect(initial?.running).toBe(true);
      initial?.step(200);
      const visiblePath = fillPath(container)?.getAttribute('d');

      const retarget = chart.beginManualUpdate(overlap(LINE_DATA_A, flat, 0));
      expect(retarget?.running).toBe(true);
      for (const elapsed of [0, 100, 200, 300, 399]) {
        retarget?.step(elapsed);
        const ghost = container.querySelector('.oc-mark-area.oc-ghost path');
        expect(ghost?.getAttribute('d')).toBe(visiblePath);
        const gradientId = /^url\(#(.+)\)$/.exec(ghost?.getAttribute('fill') ?? '')?.[1];
        const gradient =
          gradientId && container.querySelector(`linearGradient[id="${gradientId}"]`);
        expect(gradient).toBeTruthy();
        expect(opacityOf(ghost)).toBe(1);
        expect([fillPath(container)?.getAttribute('fill'), opacityOf(fillPath(container))]).toEqual(
          [flat, 0],
        );
      }
      retarget?.step(400);
      expect(container.querySelector('.oc-mark-area.oc-ghost')).toBeNull();
      expect(opacityOf(fillPath(container))).toBe(0);
    } finally {
      chart.destroy();
    }
  });
});

// ---------------------------------------------------------------------------
// Suppressed-point opacity
// ---------------------------------------------------------------------------

describe('suppressed-point opacity', () => {
  it('point with opacity="0" retains opacity="0" after transition', () => {
    // Create a line chart spec that produces point marks
    const specWithPoints: ChartSpec = {
      animation: true,
      mark: { type: 'line', point: true },
      data: LINE_DATA_A,
      encoding: {
        x: { field: 'month', type: 'ordinal' },
        y: { field: 'value', type: 'quantitative' },
      },
    };
    expectSuppressedPointStaysHidden(specWithPoints, { ...specWithPoints, data: LINE_DATA_B });
  });
});

// ---------------------------------------------------------------------------
// Sparkline transitions (exclusion removed from the gate)
// ---------------------------------------------------------------------------

describe('sparkline transitions', () => {
  it('a sparkline line morphs its path and lands on the fresh render', () => {
    const sparkA: ChartSpec = { ...lineSpec(LINE_DATA_A), display: 'sparkline' };
    const sparkB: ChartSpec = { ...lineSpec(LINE_DATA_B), display: 'sparkline' };
    assertLineAreaRoundTrip(sparkA, sparkB, 'oc-mark-line');
  });

  it('suppressed endpoint points do not flash during a sparkline update', () => {
    const sparkA: ChartSpec = {
      ...lineSpec(LINE_DATA_A),
      display: 'sparkline',
      mark: { type: 'line', point: true },
    };
    expectSuppressedPointStaysHidden(sparkA, { ...sparkA, data: LINE_DATA_B });
  });
});

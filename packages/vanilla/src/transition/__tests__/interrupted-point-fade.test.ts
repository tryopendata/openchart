/**
 * An update that interrupts SVG points still fading in carries each fade on
 * from the opacity it was drawn at. (Canvas points: `canvas-transition.test.ts`.)
 */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
});

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

/** A keyed scatter well under the canvas threshold, so it renders as SVG. */
function scatter(ids: number[], shift: number): ChartSpec {
  return {
    // Entrance off so the update gate admits the updates under test.
    animation: { enter: false, update: true },
    mark: { type: 'point' },
    data: ids.map((i) => ({ id: `p${i}`, x: i % 200, y: (i * 7 + shift) % 100 })),
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
      key: { field: 'id', type: 'nominal' },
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

/** Mount 300 points, then interrupt the update that opens 50 more at `atMs`. */
function interruptedAt(atMs: number) {
  const container = createContainer(600, 400);
  const chart = createChart(container, scatter(range(0, 300), 0));
  expect(container.querySelector('canvas')).toBeNull();
  chart.update(scatter(range(50, 350), 33));
  pumpRaf(0);
  pumpRaf(atMs);
  const [drawn, ...others] = opacities(container, OPENING);
  expect(others).toEqual([]);
  expect(opacities(container, [SURVIVOR])).toEqual(new Set(['']));
  const handle = chart.beginManualUpdate(scatter(range(50, 350), 66));
  expect(handle).not.toBeNull();
  return { container, chart, handle: handle!, drawn };
}

describe('interrupting svg points mid fade-in', () => {
  it('keeps points that had not started fading invisible, then fades them in', () => {
    // 300ms is before the first update's enter delay (120ms exit hold + 200ms).
    const { container, chart, handle, drawn } = interruptedAt(300);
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
    chart.destroy();
  });

  it('continues a half-finished fade from the opacity it was drawn at', () => {
    const { container, chart, handle, drawn } = interruptedAt(470);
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
    chart.destroy();
  });
});

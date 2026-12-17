/**
 * Axis tick label and gridline-key transitions on a column update: tick keys,
 * the exact tick texts before and after, and the removed-tick ghost.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { renderChartSVG } from '../svg-renderer';
import { runTransition } from '../transition';
import {
  columnSpec,
  compile,
  compileAndRender,
  DATA_A,
  DATA_C,
  pumpRaf,
  runToCompletion,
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
// Axis tick transitions
// ---------------------------------------------------------------------------

describe('axis tick transitions', () => {
  it('data-tick-key is stamped on tick labels', () => {
    const spec = columnSpec(DATA_A);
    const { svg } = compileAndRender(spec);

    const keys = (axis: 'x' | 'y') =>
      [...svg.querySelectorAll(`.oc-axis-${axis} .oc-axis-tick`)].map((label) => [
        label.getAttribute('data-tick-key'),
        label.textContent,
      ]);
    expect(keys('x')).toEqual([
      ['Q1', 'Q1'],
      ['Q2', 'Q2'],
      ['Q3', 'Q3'],
    ]);
    expect(keys('y')).toEqual([
      ['0', '0'],
      ['50', '50'],
      ['100', '100'],
      ['150', '150'],
      ['200', '200'],
    ]);
  });

  it('data-tick-key is stamped on gridlines', () => {
    const spec = columnSpec(DATA_A);
    const { svg } = compileAndRender(spec);

    const gridlines = svg.querySelectorAll('.oc-gridline');
    expect([...gridlines].map((line) => line.getAttribute('data-tick-key'))).toEqual([
      '0',
      '50',
      '100',
      '150',
      '200',
    ]);
  });

  it('adding a category: surviving tick labels from/to match prev/next layout tick positions', () => {
    const specA = columnSpec(DATA_A); // Q1, Q2, Q3
    const specB = columnSpec(DATA_C); // Q1, Q2, Q3, Q4

    const layoutA = compile(specA);
    const layoutB = compile(specB);

    // Surviving x-axis ticks (Q1, Q2, Q3) should have different positions
    // between layoutA and layoutB because adding Q4 changes the band scale
    const prevXTicks = layoutA.axes.x?.ticks ?? [];
    const nextXTicks = layoutB.axes.x?.ticks ?? [];

    // Q1 should exist in both
    const prevQ1 = prevXTicks.find((t) => t.label === 'Q1');
    const nextQ1 = nextXTicks.find((t) => t.label === 'Q1');
    // Adding Q4 narrows the bands, so the surviving Q1 tick moves.
    expect(nextQ1!.position).not.toBeCloseTo(prevQ1!.position, 1);

    // Now render and transition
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

    // After transition, verify tick labels are at final positions
    const tickLabels = svg.querySelectorAll('.oc-axis-x .oc-axis-tick[data-tick-key]');
    expect(tickLabels.length).toBe(nextXTicks.length);
    const q1Label = [...tickLabels].find((el) => el.textContent === 'Q1')!;
    expect(Number(q1Label.getAttribute('x'))).toBeCloseTo(
      nextQ1!.labelPosition ?? nextQ1!.position,
      3,
    );

    // No ghost elements remain
    expect(svg.querySelectorAll('.oc-ghost').length).toBe(0);
  });

  it('removed tick ghost-fades', () => {
    const specA = columnSpec(DATA_C); // Q1, Q2, Q3, Q4
    const specB = columnSpec(DATA_A); // Q1, Q2, Q3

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

    // After starting, there should be ghost tick labels for the removed Q4
    pumpRaf(0);
    const tickGhosts = svg.querySelectorAll('.oc-axis-x .oc-axis-tick.oc-ghost');
    expect([...tickGhosts].map((ghost) => ghost.textContent)).toEqual(['Q4']);

    // Run to completion
    pumpRaf(2000);

    // Ghosts should be cleaned up
    expect(svg.querySelectorAll('.oc-ghost').length).toBe(0);
  });
});

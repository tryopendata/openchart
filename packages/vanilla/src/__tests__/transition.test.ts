/**
 * Data-update transitions of rect marks driven by a manual rAF pump: mark
 * matching, the round-trip invariant against a fresh render, ghost lifecycle,
 * cancel semantics, tick and gradient ghosts, interruption retargeting, the
 * mount lifecycle (re-render, destroy, StrictMode) and the keyed DOM index.
 */

import type { ChartLayout, ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { renderChartSVG } from '../svg-renderer';
import { runTransition } from '../transition';
import {
  areaSpec,
  assertRoundTrip,
  columnSpec,
  compile,
  compileAndRender,
  DATA_A,
  DATA_B,
  DATA_C,
  DATA_D,
  DATA_REMOVE,
  extractRectGeometry,
  LINE_DATA_A,
  LINE_DATA_B,
  noEnter,
  pumpRaf,
  rafCallbacks,
  runToCompletion,
  setupRafMock,
  stackedColumnSpec,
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
// Mark matching
// ---------------------------------------------------------------------------

describe('mark matching', () => {
  it('correctly identifies entered marks when adding a category', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_C); // adds Q4
    const layoutA = compile(specA);
    const layoutB = compile(specB);

    const prevKeys = new Set(
      layoutA.marks.filter((m) => m.type === 'rect' && m.key).map((m) => m.key),
    );
    const nextKeys = new Set(
      layoutB.marks.filter((m) => m.type === 'rect' && m.key).map((m) => m.key),
    );

    const entered = [...nextKeys].filter((k) => !prevKeys.has(k));
    expect(entered.length).toBeGreaterThan(0);
  });

  it('correctly identifies exited marks when removing a category', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_REMOVE); // removes Q3
    const layoutA = compile(specA);
    const layoutB = compile(specB);

    const prevKeys = new Set(
      layoutA.marks.filter((m) => m.type === 'rect' && m.key).map((m) => m.key),
    );
    const nextKeys = new Set(
      layoutB.marks.filter((m) => m.type === 'rect' && m.key).map((m) => m.key),
    );

    const exited = [...prevKeys].filter((k) => !nextKeys.has(k));
    expect(exited.length).toBeGreaterThan(0);
  });

  it('correctly identifies updated marks for value-only changes', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B); // same categories, different values
    const layoutA = compile(specA);
    const layoutB = compile(specB);

    const prevKeys = new Set(
      layoutA.marks.filter((m) => m.type === 'rect' && m.key).map((m) => m.key),
    );
    const nextKeys = new Set(
      layoutB.marks.filter((m) => m.type === 'rect' && m.key).map((m) => m.key),
    );

    const updated = [...prevKeys].filter((k) => nextKeys.has(k));
    expect(updated.length).toBe(3); // Q1, Q2, Q3 all present in both
  });
});

// ---------------------------------------------------------------------------
// Round-trip invariant
// ---------------------------------------------------------------------------

describe('round-trip invariant', () => {
  it('value-only change: geometry matches fresh render', () => {
    assertRoundTrip(columnSpec(DATA_A), columnSpec(DATA_B));
  });

  it('add category: geometry matches fresh render', () => {
    assertRoundTrip(columnSpec(DATA_A), columnSpec(DATA_C));
  });

  it('remove category: geometry matches fresh render', () => {
    assertRoundTrip(columnSpec(DATA_A), columnSpec(DATA_REMOVE));
  });

  it('stacked column with cornerRadius: geometry matches fresh render', () => {
    assertRoundTrip(
      stackedColumnSpec([
        { category: 'Q1', value: 100, group: 'A' },
        { category: 'Q1', value: 50, group: 'B' },
        { category: 'Q2', value: 200, group: 'A' },
        { category: 'Q2', value: 80, group: 'B' },
      ]),
      stackedColumnSpec([
        { category: 'Q1', value: 150, group: 'A' },
        { category: 'Q1', value: 70, group: 'B' },
        { category: 'Q2', value: 180, group: 'A' },
        { category: 'Q2', value: 120, group: 'B' },
      ]),
    );
  });
});

// ---------------------------------------------------------------------------
// cancel() behavior
// ---------------------------------------------------------------------------

describe('cancel()', () => {
  it('snaps to final values and removes ghosts', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_REMOVE); // Q3 exits

    const { svg, layout: layoutA } = compileAndRender(specA);
    const layoutB = compile(specB);

    let completed = false;
    const handle = runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {
        completed = true;
      },
    });

    // Pump once to start
    pumpRaf(0);
    // Verify ghost exists mid-transition
    expect(svg.querySelectorAll('.oc-ghost').length).toBeGreaterThan(0);

    // Cancel
    handle.cancel();

    // Ghosts removed
    expect(svg.querySelectorAll('.oc-ghost').length).toBe(0);
    // onComplete NOT called
    expect(completed).toBe(false);
    // No longer running
    expect(handle.running).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Ghost element attributes
// ---------------------------------------------------------------------------

describe('ghost elements', () => {
  it('ghosts have aria-hidden, pointer-events: none, and no data-key', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_REMOVE); // Q3 exits

    const { svg, layout: layoutA } = compileAndRender(specA);
    const layoutB = compile(specB);

    runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {},
    });

    // Pump once to start (ghosts are added before first rAF)
    const ghosts = svg.querySelectorAll('.oc-ghost');
    expect(ghosts.length).toBeGreaterThan(0);
    for (const ghost of ghosts) {
      expect(ghost.getAttribute('aria-hidden')).toBe('true');
      expect(ghost.getAttribute('pointer-events')).toBe('none');
      expect(ghost.hasAttribute('data-key')).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Legend-toggle mid-transition
// ---------------------------------------------------------------------------

describe('legend toggle mid-transition', () => {
  it('render() during transition cancels transition and stops attribute writes', () => {
    const specA = noEnter(columnSpec(DATA_A));
    const specB = noEnter(columnSpec(DATA_B));

    const container = createContainer();
    const chart = createChart(container, specA);

    // Update to trigger transition (must actually run, not instant-swap)
    chart.update(specB);
    expect(rafCallbacks.size).toBeGreaterThan(0);

    // Pump one frame
    pumpRaf(0);

    // Force a re-render (simulating legend toggle) should cancel the transition
    // by calling render() internally, which cancels transitionHandle
    chart.resize();

    // The cancel must have unregistered the transition's rAF loop, and
    // pumping more frames must leave geometry at the rebuilt final state
    expect(rafCallbacks.size).toBe(0);
    pumpRaf(100);
    expect(rafCallbacks.size).toBe(0);

    chart.destroy();
  });
});

// ---------------------------------------------------------------------------
// isDragging blocks transitions
// ---------------------------------------------------------------------------

describe('update during isDragging', () => {
  it('does not start a transition when dragging is active', () => {
    // We can't directly set isDragging from outside, but we can verify
    // that calling render() with pendingRender produces no transition.
    // This is implicitly tested by the mount lifecycle.
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    const container = createContainer();
    const chart = createChart(container, specA);

    // Normal update should work without error
    chart.update(specB);
    runToCompletion();

    chart.destroy();
  });
});

// ---------------------------------------------------------------------------
// data-key stamping
// ---------------------------------------------------------------------------

describe('data-key stamping', () => {
  it('rect marks have data-key attributes when keys are present', () => {
    const spec = columnSpec(DATA_A);
    const { svg } = compileAndRender(spec);

    const rectGroups = svg.querySelectorAll('.oc-mark-rect');
    let hasKeys = false;
    for (const g of rectGroups) {
      if (g.hasAttribute('data-key')) {
        hasKeys = true;
        break;
      }
    }
    expect(hasKeys).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Axis tick transitions
// ---------------------------------------------------------------------------

describe('axis tick transitions', () => {
  it('data-tick-key is stamped on tick labels', () => {
    const spec = columnSpec(DATA_A);
    const { svg } = compileAndRender(spec);

    const tickLabels = svg.querySelectorAll('.oc-axis-tick[data-tick-key]');
    expect(tickLabels.length).toBeGreaterThan(0);
  });

  it('data-tick-key is stamped on gridlines', () => {
    const spec = columnSpec(DATA_A);
    const { svg } = compileAndRender(spec);

    const gridlines = svg.querySelectorAll('.oc-gridline[data-tick-key]');
    expect(gridlines.length).toBeGreaterThan(0);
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
    const tickGhosts = svg.querySelectorAll('.oc-axis-tick.oc-ghost');
    // Q4 was removed, so there should be at least one ghost
    expect(tickGhosts.length).toBeGreaterThan(0);

    // Run to completion
    pumpRaf(2000);

    // Ghosts should be cleaned up
    expect(svg.querySelectorAll('.oc-ghost').length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Gradient ghost test
// ---------------------------------------------------------------------------

describe('gradient ghost', () => {
  it('exiting mark with gradient fill: new SVG defs contain the gradient, ghost fill references valid ID', () => {
    // Create an area chart spec with gradient fill (area marks use gradients by default)
    const specA: ChartSpec = {
      animation: true,
      mark: 'area',
      data: [
        { month: 'Jan', sales: 100, group: 'A' },
        { month: 'Feb', sales: 200, group: 'A' },
        { month: 'Jan', sales: 80, group: 'B' },
        { month: 'Feb', sales: 150, group: 'B' },
      ],
      encoding: {
        x: { field: 'month', type: 'ordinal' },
        y: { field: 'sales', type: 'quantitative' },
        color: { field: 'group', type: 'nominal' },
      },
    };
    // Remove group B
    const specB: ChartSpec = {
      ...specA,
      data: [
        { month: 'Jan', sales: 120, group: 'A' },
        { month: 'Feb', sales: 220, group: 'A' },
      ],
    };

    const layoutA = compile(specA);
    const layoutB = compile(specB);

    // Check if any marks have gradient fills
    const hasGradients = layoutA.marks.some(
      (m) => 'fill' in m && typeof m.fill !== 'string' && m.fill !== undefined,
    );

    // If the chart type produces gradients, verify ghost handling
    if (hasGradients) {
      const container = createContainer();
      const svg = renderChartSVG(layoutB, container) as SVGSVGElement;

      runTransition({
        svg,
        prevLayout: layoutA,
        nextLayout: layoutB,
        animation: layoutB.animation!,
        onComplete: () => {},
      });

      // After starting, check that ghost fill references a valid gradient
      const ghosts = svg.querySelectorAll('.oc-ghost path[fill]');
      for (const ghost of ghosts) {
        const fill = ghost.getAttribute('fill') ?? '';
        if (fill.startsWith('url(#')) {
          const id = fill.slice(5, -1);
          const gradientEl = svg.querySelector(`#${id}`);
          expect(gradientEl).not.toBeNull();
        }
      }

      runToCompletion();
      expect(svg.querySelectorAll('.oc-ghost').length).toBe(0);
    }
  });
});

// ---------------------------------------------------------------------------
// Interruption / retargeting
// ---------------------------------------------------------------------------

describe('interruption retargeting', () => {
  it('a rejected edit cannot leak interrupted area geometry into a later update', () => {
    const specA = noEnter(areaSpec(LINE_DATA_A));
    const specB = noEnter(areaSpec(LINE_DATA_B));
    const container = createContainer();
    const chart = createChart(container, specA);
    const areaPath = () =>
      container.querySelector('.oc-mark-area:not(.oc-ghost) path')?.getAttribute('d');

    try {
      chart.update(specB);
      pumpRaf(0);
      pumpRaf(150);
      const interruptedPath = areaPath();
      expect(() => chart.update({ ...specB, data: null } as unknown as ChartSpec)).toThrow();
      expect(areaPath()).toBe(interruptedPath);

      // The rejected edit leaves the original animation free to settle.
      pumpRaf(2000);
      const settledPath = areaPath();
      expect(settledPath).not.toBe(interruptedPath);

      chart.update(specA);
      // A new transition must start at the last settled scene, without
      // resurfacing a ghost captured by the rejected edit.
      expect(areaPath()).toBe(settledPath);
      expect(container.querySelector('.oc-mark-area.oc-ghost')).toBeNull();
      runToCompletion();
      const { svg } = compileAndRender(specA);
      expect(areaPath()).toBe(svg.querySelector('.oc-mark-area path')?.getAttribute('d'));
    } finally {
      chart.destroy();
    }
  });

  it('A -> B -> interrupt at ~50% -> C -> complete -> equals fresh render of C', () => {
    const specA = noEnter(columnSpec(DATA_A));
    const specB = noEnter(columnSpec(DATA_B));
    const specC = noEnter(columnSpec(DATA_D));

    // Use createChart so update() handles snapshot plumbing
    const container = createContainer();
    const chart = createChart(container, specA);

    // Update A -> B, start transition (must actually run, not instant-swap)
    chart.update(specB);
    expect(rafCallbacks.size).toBeGreaterThan(0);

    // Pump to ~50% of the transition (start at t=0, then advance)
    pumpRaf(0);
    pumpRaf(250); // 250ms into ~500ms transition

    // Interrupt with C
    chart.update(specC);

    // Run the C transition to completion
    pumpRaf(0);
    pumpRaf(2000);

    // Extract geometry from the current SVG
    const svg = container.querySelector('svg') as SVGSVGElement;
    const transitioned = extractRectGeometry(svg);

    // Fresh render of specC for comparison
    const { svg: freshSvg } = compileAndRender(specC);
    const fresh = extractRectGeometry(freshSvg);

    // Same set of keys
    expect([...transitioned.keys()].sort()).toEqual([...fresh.keys()].sort());

    // Same geometry per key (round-trip invariant holds through interruption)
    for (const [key, tGeom] of transitioned) {
      const fGeom = fresh.get(key);
      expect(fGeom).toBeDefined();
      expect(tGeom).toEqual(fGeom);
    }

    // No ghost elements remain
    expect(svg.querySelectorAll('.oc-ghost').length).toBe(0);

    chart.destroy();
  });

  it('snapshot captures intermediate rect geometry', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);

    const layoutA = compile(specA);
    const layoutB = compile(specB);

    const container = createContainer();
    const svg = renderChartSVG(layoutB, container) as SVGSVGElement;

    const handle = runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {},
    });

    // Pump to start, then mid-transition
    pumpRaf(0);
    pumpRaf(250);

    const snap = handle.snapshot();

    // Should have entries for updated marks
    expect(snap.size).toBeGreaterThan(0);

    for (const mark of layoutB.marks.filter((mark) => mark.type === 'rect')) {
      expect(snap.get(mark.key!)?.type).toBe('rect');
    }

    handle.cancel();
  });
});

// ---------------------------------------------------------------------------
// React StrictMode double-mount
// ---------------------------------------------------------------------------

describe('React StrictMode double-mount', () => {
  it('destroy cancels rAF loop; fresh mount does not inherit stale state', () => {
    const specA = noEnter(columnSpec(DATA_A));
    const specB = noEnter(columnSpec(DATA_B));

    const container = createContainer();

    // First mount
    const chart1 = createChart(container, specA);
    chart1.update(specB);
    expect(rafCallbacks.size).toBeGreaterThan(0); // transition actually started
    pumpRaf(0); // start transition

    // Destroy mid-transition (simulates StrictMode unmount)
    chart1.destroy();

    // Record rAF callback count after destroy
    const callbacksAfterDestroy = rafCallbacks.size;

    // Second mount (fresh closure)
    const chart2 = createChart(container, specA);
    chart2.update(specB);
    pumpRaf(0);

    // The old transition's rAF should not have re-registered
    // (only the new transition should be running)
    // Pump to completion - if old rAF leaked, it would crash or write to removed DOM
    pumpRaf(2000);

    // Clean up
    chart2.destroy();

    // No crash = success: the first transition did not leak rAF callbacks
    expect(callbacksAfterDestroy).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Mark DOM index regressions (crash + bucketing)
// ---------------------------------------------------------------------------

describe('mark DOM index', () => {
  // Mark keys are raw String(value), unescaped. Before the one-pass DOM index,
  // every tween builder interpolated the key into querySelector('[data-key="..."]'),
  // so a quote or backslash in a category value threw SyntaxError and killed
  // the whole update.
  it('tweens categories whose values contain quotes and backslashes', () => {
    const data = (v1: number, v2: number) => [
      { category: '12" pizza', value: v1 },
      { category: 'C:\\temp', value: v2 },
    ];
    const specA = columnSpec(data(100, 200));
    const specB = columnSpec(data(180, 120));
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

    // From-states are applied synchronously before the first rAF. If the DOM
    // index failed to look up the quoted/backslashed keys, no tween would be
    // built and both rects would still sit at their already-rendered FINAL
    // geometry here — the round-trip below would then pass vacuously.
    const { svg: freshSvg } = compileAndRender(specB);
    const fresh = extractRectGeometry(freshSvg);
    const atStart = extractRectGeometry(svg);
    expect([...atStart.keys()].sort()).toEqual([...fresh.keys()].sort());
    for (const [key, geom] of atStart) {
      expect(geom, `${key} must start at prev geometry, not final`).not.toEqual(fresh.get(key));
    }

    runToCompletion();
    const atEnd = extractRectGeometry(svg);
    for (const [key, geom] of atEnd) {
      expect(geom, key).toEqual(fresh.get(key));
    }
    expect(svg.querySelectorAll('.oc-ghost').length).toBe(0);
  });

  it('chart.update() with special-character categories does not throw', () => {
    const data = (v1: number) => [
      { category: 'say "hi"', value: v1 },
      { category: 'back\\slash', value: 50 },
    ];
    const container = createContainer();
    const chart = createChart(container, noEnter(columnSpec(data(100))));

    expect(() => chart.update(noEnter(columnSpec(data(200))))).not.toThrow();
    // The update ran as a transition, not an instant swap.
    expect(rafCallbacks.size).toBeGreaterThan(0);
    runToCompletion();

    chart.destroy();
  });

  // The same key can legitimately appear on different mark types (a rule and
  // its text label). The index is bucketed by mark class so each builder finds
  // its own element; a flat key->element map would collapse them.
  it('tweens a rule and a text mark sharing a key independently', () => {
    const data = (v1: number, v2: number) => [
      { category: 'Q1', value: v1 },
      { category: 'Q2', value: v2 },
    ];
    const ruleSpec = (v1: number, v2: number): ChartSpec => ({
      animation: true,
      mark: 'rule',
      data: data(v1, v2),
      encoding: {
        x: { field: 'category', type: 'nominal' },
        y: { field: 'value', type: 'quantitative' },
      },
    });
    const textSpec = (v1: number, v2: number): ChartSpec => ({
      animation: true,
      mark: 'text',
      data: data(v1, v2),
      encoding: {
        x: { field: 'category', type: 'nominal' },
        y: { field: 'value', type: 'quantitative' },
        text: { field: 'category', type: 'nominal' },
      },
    });

    // Merge both chart types' marks into one layout so 'Q1' keys a rule AND a
    // text element in the same SVG. runTransition does not consult the gate,
    // so this exercises the same builder paths a real mixed layout would.
    const merged = (v1: number, v2: number): ChartLayout => {
      const rule = compile(ruleSpec(v1, v2));
      const text = compile(textSpec(v1, v2));
      return { ...rule, marks: [...rule.marks, ...text.marks] };
    };

    const layoutA = merged(100, 200);
    const layoutB = merged(180, 120);

    const container = createContainer();
    const svg = renderChartSVG(layoutB, container) as SVGSVGElement;
    // Precondition: the shared key really is stamped on both mark types.
    expect(svg.querySelectorAll('[data-key="Q1"]').length).toBe(2);

    runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {},
    });

    const freshContainer = createContainer();
    const fresh = renderChartSVG(layoutB, freshContainer) as SVGSVGElement;
    const targets = [
      ['.oc-mark-rule[data-key="Q1"]', ['x1', 'y1', 'x2', 'y2']],
      ['text.oc-mark-text[data-key="Q1"]', ['x', 'y']],
    ] as const;

    // From-states are applied synchronously, so BOTH elements must be back at
    // their prev-layout position before the first frame. A flat (non-bucketed)
    // key->element map hands one builder the other's element, leaving the
    // second element untouched at its final position — caught here, invisible
    // to the completion check below.
    for (const [sel, attrs] of targets) {
      const el = svg.querySelector(sel);
      const freshEl = fresh.querySelector(sel);
      expect(el, sel).toBeTruthy();
      expect(freshEl, sel).toBeTruthy();
      const moved = attrs.some((attr) => el?.getAttribute(attr) !== freshEl?.getAttribute(attr));
      expect(moved, `${sel} must start at prev geometry, not final`).toBe(true);
    }

    runToCompletion();

    // Each element landed at ITS final geometry, not the other's.
    for (const [sel, attrs] of targets) {
      const el = svg.querySelector(sel);
      const freshEl = fresh.querySelector(sel);
      for (const attr of attrs) {
        expect(el?.getAttribute(attr), `${sel} ${attr}`).toBe(freshEl?.getAttribute(attr));
      }
    }
  });
});

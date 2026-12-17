/**
 * The canTransition gate: each check that decides whether a data update tweens
 * or snaps, for column, line, area and canvas-mode layouts, and the
 * prefers-reduced-motion refusal.
 */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { renderChartSVG } from '../svg-renderer';
import {
  CANVAS_DEFAULT_UPDATE_MAX_MARKS,
  canTransition,
  DEFAULT_UPDATE_MAX_MARKS,
  runTransition,
} from '../transition';
import {
  areaSpec,
  columnSpec,
  compile,
  DATA_A,
  DATA_B,
  LINE_DATA_A,
  LINE_DATA_B,
  lineSpec,
  passingGateArgs,
  pumpRaf,
  setupRafMock,
  withMaxMarks,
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
// canTransition gate tests
// ---------------------------------------------------------------------------

describe('canTransition gate', () => {
  it('passes when all conditions are met', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    expect(canTransition(passingGateArgs(specA, specB))).toBe(true);
  });

  it('gate 1: fails when prevLayout is null', () => {
    const specB = columnSpec(DATA_B);
    expect(
      canTransition({
        prevLayout: null,
        nextLayout: compile(specB),
        prevSpec: columnSpec(DATA_A),
        nextSpec: specB,
        isFirstRender: false,
        entranceInFlight: false,
      }),
    ).toBe(false);
  });

  it('gate 1: fails when prevSpec is null', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    expect(
      canTransition({
        prevLayout: compile(specA),
        nextLayout: compile(specB),
        prevSpec: null,
        nextSpec: specB,
        isFirstRender: false,
        entranceInFlight: false,
      }),
    ).toBe(false);
  });

  it('gate 1: fails on first render', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    const args = passingGateArgs(specA, specB);
    args.isFirstRender = true;
    expect(canTransition(args)).toBe(false);
  });

  it('gate 2: fails when animation.update is absent', () => {
    const specA = columnSpec(DATA_A);
    const specB: ChartSpec = { ...columnSpec(DATA_B), animation: { update: false } };
    const args = passingGateArgs(specA, specB);
    expect(canTransition(args)).toBe(false);
  });

  it('gate 3: fails when mark type differs', () => {
    // Don't compile - just test the gate logic with raw spec objects
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    const args = passingGateArgs(specA, specB);
    // Override nextSpec to have a different mark type
    args.nextSpec = { ...specB, mark: 'line' };
    expect(canTransition(args)).toBe(false);
  });

  it('gate 3: fails for unsupported mark type', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    const args = passingGateArgs(specA, specB);
    // Every built-in mark tweens now; a mark outside TRANSITIONABLE_MARKS snaps
    args.prevSpec = { ...specA, mark: 'unsupported' };
    args.nextSpec = { ...specB, mark: 'unsupported' };
    expect(canTransition(args)).toBe(false);
  });

  it('gate 3: passes for line mark type', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    const args = passingGateArgs(specA, specB);
    args.prevSpec = { ...specA, mark: 'line' };
    args.nextSpec = { ...specB, mark: 'line' };
    expect(canTransition(args)).toBe(true);
  });

  it('gate 3: passes for area mark type', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    const args = passingGateArgs(specA, specB);
    args.prevSpec = { ...specA, mark: 'area' };
    args.nextSpec = { ...specB, mark: 'area' };
    expect(canTransition(args)).toBe(true);
  });

  it('gate 4: fails when encoding field changes', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    const args = passingGateArgs(specA, specB);
    // Override nextSpec encoding to change a field
    args.nextSpec = {
      ...specB,
      encoding: {
        x: { field: 'other', type: 'nominal' },
        y: { field: 'value', type: 'quantitative' },
      },
    };
    expect(canTransition(args)).toBe(false);
  });

  it('no sparkline exclusion: sparkline display transitions like any other chart', () => {
    const specA: ChartSpec = { ...columnSpec(DATA_A), display: 'sparkline' };
    const specB: ChartSpec = { ...columnSpec(DATA_B), display: 'sparkline' };
    expect(canTransition(passingGateArgs(specA, specB))).toBe(true);
  });

  it('gate 5: fails when entrance is in flight', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    const args = passingGateArgs(specA, specB);
    args.entranceInFlight = true;
    expect(canTransition(args)).toBe(false);
  });

  it('allows compatible geometry to retarget when dimensions change', () => {
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    expect(
      canTransition({
        prevLayout: compile(specA, 600, 400),
        nextLayout: compile(specB, 800, 400),
        prevSpec: specA,
        nextSpec: specB,
        isFirstRender: false,
        entranceInFlight: false,
      }),
    ).toBe(true);
  });

  it('gate 7: fails when mark count exceeds 500', () => {
    // Build a spec with > 500 data points
    const bigData = Array.from({ length: 501 }, (_, i) => ({
      category: `cat-${i}`,
      value: i,
    }));
    const specA = columnSpec(DATA_A);
    const specB = columnSpec(bigData);
    const args = passingGateArgs(specA, specB);
    expect(canTransition(args)).toBe(false);
  });

  it('gate 7: passes above 500 when animation.update.maxMarks raises the cap', () => {
    const bigData = Array.from({ length: 501 }, (_, i) => ({
      category: `cat-${i}`,
      value: i,
    }));
    const specA = withMaxMarks(columnSpec(DATA_A), 5000);
    const specB = withMaxMarks(columnSpec(bigData), 5000);
    expect(canTransition(passingGateArgs(specA, specB))).toBe(true);
  });

  it('gate 7: still fails when maxMarks is raised but not enough', () => {
    const bigData = Array.from({ length: 501 }, (_, i) => ({
      category: `cat-${i}`,
      value: i,
    }));
    const specA = withMaxMarks(columnSpec(DATA_A), 100);
    const specB = withMaxMarks(columnSpec(bigData), 100);
    expect(canTransition(passingGateArgs(specA, specB))).toBe(false);
  });

  it('gate 7: honors a maxMarks lowered below the default', () => {
    const data = Array.from({ length: 401 }, (_, i) => ({
      category: `cat-${i}`,
      value: i,
    }));
    const specA = withMaxMarks(columnSpec(DATA_A), 400);
    const specB = withMaxMarks(columnSpec(data), 400);
    // 401 marks against a cap of 400 -> instant swap, even though the
    // default cap of 500 would have allowed it.
    expect(canTransition(passingGateArgs(specA, specB))).toBe(false);
  });

  it('gate 7: DEFAULT_UPDATE_MAX_MARKS is the applied default', () => {
    const atCap = Array.from({ length: DEFAULT_UPDATE_MAX_MARKS }, (_, i) => ({
      category: `cat-${i}`,
      value: i,
    }));
    const specA = columnSpec(DATA_A);
    expect(canTransition(passingGateArgs(specA, columnSpec(atCap)))).toBe(true);
  });

  it('gate 7: counts the PREV layout too, so a shrink past the cap is barred', () => {
    // Exit ghosts are rendered into the destination surface, one element per
    // departing mark. Judging by `next` alone reads 400 as cheap while the
    // update would actually mint ~600 ghost circles.
    const big = Array.from({ length: 1000 }, (_, i) => ({ category: `cat-${i}`, value: i }));
    const small = Array.from({ length: 400 }, (_, i) => ({ category: `cat-${i}`, value: i }));
    const specA = columnSpec(big);
    const specB = columnSpec(small);
    expect(canTransition(passingGateArgs(specA, specB))).toBe(false);

    // Same shrink, cap raised above the PREV count -> allowed.
    expect(
      canTransition(passingGateArgs(withMaxMarks(specA, 5000), withMaxMarks(specB, 5000))),
    ).toBe(true);
  });

  it('gate 7: canvas mode gets its own, far higher default cap', () => {
    const scatter = (n: number, yShift: number): ChartSpec => ({
      animation: true,
      mark: 'point',
      data: Array.from({ length: n }, (_, i) => ({
        id: `p${i}`,
        x: i,
        y: (i * 7 + yShift) % 100,
      })),
      encoding: {
        x: { field: 'x', type: 'quantitative' },
        y: { field: 'y', type: 'quantitative' },
        key: { field: 'id', type: 'nominal' },
      },
    });
    // `renderer` is always explicit here: at 4,341 points the auto threshold
    // would promote to canvas on its own, and this test is specifically
    // about the two caps differing.
    const compileAs = (spec: ChartSpec, renderer: 'canvas' | 'svg') =>
      compileChart(spec, { width: 600, height: 400, renderer });

    // 4,341 points: far past the SVG cap of 500, well under the canvas 20,000.
    const svgA = compileAs(scatter(4341, 0), 'svg');
    const svgB = compileAs(scatter(4341, 33), 'svg');
    expect(svgB.markRenderMode).toBeUndefined();
    expect(
      canTransition({
        prevLayout: svgA,
        nextLayout: svgB,
        prevSpec: scatter(4341, 0),
        nextSpec: scatter(4341, 33),
        isFirstRender: false,
        entranceInFlight: false,
      }),
    ).toBe(false);

    const canvasA = compileAs(scatter(4341, 0), 'canvas');
    const canvasB = compileAs(scatter(4341, 33), 'canvas');
    expect(canvasB.markRenderMode).toBe('canvas');
    expect(
      canTransition({
        prevLayout: canvasA,
        nextLayout: canvasB,
        prevSpec: scatter(4341, 0),
        nextSpec: scatter(4341, 33),
        isFirstRender: false,
        entranceInFlight: false,
      }),
    ).toBe(true);
  });

  it('gate 7: CANVAS_DEFAULT_UPDATE_MAX_MARKS is the applied canvas default', () => {
    // 20k+ points: 'auto' promotes to canvas, no explicit renderer needed.
    const scatter = (n: number, yShift: number): ChartSpec => ({
      mark: 'point',
      data: Array.from({ length: n }, (_, i) => ({
        id: `p${i}`,
        x: i,
        y: (i * 7 + yShift) % 100,
      })),
      encoding: {
        x: { field: 'x', type: 'quantitative' },
        y: { field: 'y', type: 'quantitative' },
        key: { field: 'id', type: 'nominal' },
      },
    });
    const over = CANVAS_DEFAULT_UPDATE_MAX_MARKS + 1;
    const specA = scatter(over, 0);
    const specB = scatter(over, 33);
    expect(
      canTransition({
        prevLayout: compile(specA),
        nextLayout: compile(specB),
        prevSpec: specA,
        nextSpec: specB,
        isFirstRender: false,
        entranceInFlight: false,
      }),
    ).toBe(false);
  });

  it('gate 7: a raised cap produces real tweened motion, not just a passing gate', () => {
    // End-to-end guard: 501 keyed scatter points with maxMarks raised must
    // actually interpolate. A gate that returns true but tweens nothing would
    // still leave the blog morph snapping.
    const keyedScatter = (yShift: number): ChartSpec => ({
      animation: { update: { maxMarks: 5000 } },
      mark: 'point',
      data: Array.from({ length: 501 }, (_, i) => ({
        id: `p${i}`,
        x: i,
        y: (i * 7 + yShift) % 100,
      })),
      encoding: {
        x: { field: 'x', type: 'quantitative' },
        y: { field: 'y', type: 'quantitative' },
        key: { field: 'id', type: 'nominal' },
      },
    });

    const specA = keyedScatter(0);
    const specB = keyedScatter(33);
    const layoutA = compile(specA);
    const layoutB = compile(specB);

    expect(layoutB.animation?.update?.maxMarks).toBe(5000);
    expect(
      canTransition({
        prevLayout: layoutA,
        nextLayout: layoutB,
        prevSpec: specA,
        nextSpec: specB,
        isFirstRender: false,
        entranceInFlight: false,
      }),
    ).toBe(true);

    // Render from layoutB as mount.ts does, then transition from layoutA.
    const container = createContainer();
    const svg = renderChartSVG(layoutB, container) as SVGSVGElement;
    const sampled = svg.querySelector('circle.oc-mark-point[data-key]') as SVGCircleElement;
    const key = sampled.getAttribute('data-key');
    const finalCy = sampled.getAttribute('cy');
    const startCy = (
      layoutA.marks.find((m) => m.type === 'point' && m.key === key) as { cy: number }
    ).cy;
    // Guard the fixture: a point that does not move proves nothing.
    expect(Number(finalCy)).not.toBeCloseTo(startCy, 1);

    const handle = runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {},
    });
    expect(handle).not.toBeNull();

    // t=0 rewinds to the from-state...
    pumpRaf(0);
    expect(Number(sampled.getAttribute('cy'))).toBeCloseTo(startCy, 1);

    // ...mid-flight sits strictly between from and to...
    pumpRaf(250);
    const midCy = Number(sampled.getAttribute('cy'));
    expect(midCy).not.toBeCloseTo(startCy, 1);
    expect(midCy).not.toBeCloseTo(Number(finalCy), 1);

    // ...and it lands exactly on the rendered geometry.
    pumpRaf(2000);
    expect(sampled.getAttribute('cy')).toBe(finalCy);
  });

  it('gate 8: fails when geometry is identical (zero-delta)', () => {
    const specA = columnSpec(DATA_A);
    // Same data = same geometry
    expect(canTransition(passingGateArgs(specA, specA))).toBe(false);
  });

  it('gate 8: passes when only an annotation was added', () => {
    // Regression: gate 8 used to inspect layout.marks only. Annotations are not
    // marks, so an annotate-only step reported "nothing changed", the whole
    // transition was skipped, and the annotation popped in on render()'s
    // instant swap -- with the fade code sitting unreachable further down.
    const specA = columnSpec(DATA_A);
    const specB: ChartSpec = {
      ...columnSpec(DATA_A),
      annotations: [{ type: 'text', x: 'Q1', y: 100, text: 'Note' }],
    };
    expect(canTransition(passingGateArgs(specA, specB))).toBe(true);
  });

  it('gate 8: passes when only the highlight changed', () => {
    // Regression: a highlight mute recolors marks without moving them, so this
    // also read as a zero-delta and snapped.
    const base: ChartSpec = {
      animation: true,
      mark: 'line',
      data: [
        { month: 'Jan', value: 10, series: 'A' },
        { month: 'Feb', value: 20, series: 'A' },
        { month: 'Jan', value: 30, series: 'B' },
        { month: 'Feb', value: 40, series: 'B' },
      ],
      encoding: {
        x: { field: 'month', type: 'ordinal' },
        y: { field: 'value', type: 'quantitative' },
        color: { field: 'series', type: 'nominal' },
      },
    };
    const highlighted: ChartSpec = {
      ...base,
      encoding: { ...base.encoding, color: { field: 'series', type: 'nominal', highlight: ['A'] } },
    };
    expect(canTransition(passingGateArgs(base, highlighted))).toBe(true);
  });

  it('gate 9: fails when prefers-reduced-motion is active', () => {
    const original = window.matchMedia;
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));

    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    expect(canTransition(passingGateArgs(specA, specB))).toBe(false);

    vi.stubGlobal('matchMedia', original);
  });
});

// ---------------------------------------------------------------------------
// Line/area canTransition gate integration
// ---------------------------------------------------------------------------

describe('canTransition for line/area', () => {
  it('passes for line chart with different values', () => {
    const specA = lineSpec(LINE_DATA_A);
    const specB = lineSpec(LINE_DATA_B);
    expect(canTransition(passingGateArgs(specA, specB))).toBe(true);
  });

  it('passes for area chart with different values', () => {
    const specA = areaSpec(LINE_DATA_A);
    const specB = areaSpec(LINE_DATA_B);
    expect(canTransition(passingGateArgs(specA, specB))).toBe(true);
  });

  it('fails for line to area mark type change', () => {
    const specA = lineSpec(LINE_DATA_A);
    const specB = areaSpec(LINE_DATA_A); // same data, different mark
    // Can't call passingGateArgs because the mark types differ and compilation
    // produces different layouts. Test the gate logic directly.
    expect(
      canTransition({
        prevLayout: compile(specA),
        nextLayout: compile(specB),
        prevSpec: specA,
        nextSpec: specB,
        isFirstRender: false,
        entranceInFlight: false,
      }),
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Reduced motion
// ---------------------------------------------------------------------------

describe('reduced motion', () => {
  it('canTransition returns false when prefers-reduced-motion matches', () => {
    const original = window.matchMedia;
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));

    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    expect(canTransition(passingGateArgs(specA, specB))).toBe(false);

    vi.stubGlobal('matchMedia', original);
  });

  it('canTransition returns true when reduced-motion is not active', () => {
    const original = window.matchMedia;
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));

    const specA = columnSpec(DATA_A);
    const specB = columnSpec(DATA_B);
    expect(canTransition(passingGateArgs(specA, specB))).toBe(true);

    vi.stubGlobal('matchMedia', original);
  });
});

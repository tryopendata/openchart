/**
 * Pie and donut slice transitions: label coordinates when the center moves,
 * path morphs, exit ghosts, entering slices, snapshots and interrupted updates.
 */

import type { ChartLayout, ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { renderChartSVG } from '../svg-renderer';
import { canTransition, canTransitionSpecShape, runTransition } from '../transition';
import {
  compile,
  compileAndRender,
  extractPathD,
  noEnter,
  passingGateArgs,
  pumpRaf,
  rafCallbacks,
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
// Arc (pie/donut) transitions
// ---------------------------------------------------------------------------

const STATUS_A = [
  { status: 'Healthy', services: 24 },
  { status: 'Degraded', services: 4 },
  { status: 'Down', services: 2 },
];

const STATUS_B = [
  { status: 'Healthy', services: 20 },
  { status: 'Degraded', services: 7 },
  { status: 'Down', services: 3 },
];

/** Donut spec with animation enabled. */
function donutSpec(
  data: Array<{ status: string; services: number }>,
  thetaField = 'services',
): ChartSpec {
  return {
    animation: true,
    mark: { type: 'arc', innerRadius: 55 },
    data,
    encoding: {
      theta: { field: thetaField, type: 'quantitative' },
      color: { field: 'status', type: 'nominal' },
    },
    legend: { show: false },
    labels: { density: 'none' },
  };
}

describe('arc transitions', () => {
  it('keeps labels in the arc group coordinate system when the center moves on resize', () => {
    const spec = { ...donutSpec(STATUS_A), labels: { density: 'all' as const } };
    const previous = compile(spec, 600, 400);
    const next = compile(spec, 800, 500);
    const svg = renderChartSVG(next, createContainer(800, 500)) as SVGSVGElement;
    const handle = runTransition({
      svg,
      prevLayout: previous,
      nextLayout: next,
      animation: next.animation!,
      manual: true,
      onComplete: () => {},
    });
    const before = previous.marks.find((mark) => mark.type === 'arc' && mark.label?.visible);
    if (before?.type !== 'arc' || !before.label) throw new Error('Missing labeled arc');
    const group = [...svg.querySelectorAll('[data-mark-id]')].find(
      (element) => element.getAttribute('data-key') === before.key,
    )!;
    const label = group.querySelector('.oc-mark-label')!;
    expect(group.getAttribute('transform')).toBe(
      `translate(${before.center.x},${before.center.y})`,
    );
    expect(Number(label.getAttribute('x')) + before.center.x).toBeCloseTo(before.label.x);
    expect(Number(label.getAttribute('y')) + before.center.y).toBeCloseTo(before.label.y);
    handle.cancel();
    const after = next.marks.find((mark) => mark.key === before.key);
    if (after?.type !== 'arc' || !after.label) throw new Error('Missing resized arc');
    expect(Number(label.getAttribute('x')) + after.center.x).toBeCloseTo(after.label.x);
    expect(Number(label.getAttribute('y')) + after.center.y).toBeCloseTo(after.label.y);
  });

  it('canTransition passes for a donut data update', () => {
    expect(canTransition(passingGateArgs(donutSpec(STATUS_A), donutSpec(STATUS_B)))).toBe(true);
  });

  it('canTransitionSpecShape rejects a changed theta field', () => {
    const specA = donutSpec(STATUS_A);
    const specB = donutSpec(STATUS_B, 'other');
    expect(canTransitionSpecShape(specA, specB)).toBe(false);
  });

  it('a matched slice morphs its path and lands on the rendered geometry', () => {
    const layoutA = compile(donutSpec(STATUS_A));
    const layoutB = compile(donutSpec(STATUS_B));

    const container = createContainer();
    const svg = renderChartSVG(layoutB, container) as SVGSVGElement;
    const group = svg.querySelector('.oc-mark-arc[data-key="Healthy"]') as SVGElement;
    expect(group).toBeTruthy();
    const path = group.querySelector('path') as SVGPathElement;
    const finalD = path.getAttribute('d');

    // Guard the fixture: the slice's angles must actually change.
    const arcA = layoutA.marks.find((m) => m.type === 'arc' && m.key === 'Healthy') as {
      endAngle: number;
    };
    const arcB = layoutB.marks.find((m) => m.type === 'arc' && m.key === 'Healthy') as {
      endAngle: number;
    };
    expect(arcA.endAngle).not.toBeCloseTo(arcB.endAngle, 3);

    runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {},
    });

    // From-state applied synchronously: not the final path anymore.
    const startD = path.getAttribute('d');
    expect(startD).not.toBe(finalD);

    // Mid-flight differs from both endpoints.
    pumpRaf(0);
    pumpRaf(250);
    const midD = path.getAttribute('d');
    expect(midD).not.toBe(startD);
    expect(midD).not.toBe(finalD);

    // Snap-to-final restores the engine's exact rendered path.
    pumpRaf(2000);
    expect(path.getAttribute('d')).toBe(finalD);
  });

  it('a removed slice gets a ghost that is cleaned up at completion', () => {
    const withDown = donutSpec(STATUS_A);
    const withoutDown = donutSpec(STATUS_A.filter((d) => d.status !== 'Down'));
    const layoutA = compile(withDown);
    const layoutB = compile(withoutDown);

    const container = createContainer();
    const svg = renderChartSVG(layoutB, container) as SVGSVGElement;
    expect(svg.querySelector('.oc-mark-arc[data-key="Down"]')).toBeNull();

    runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {},
    });

    const ghost = svg.querySelector('.oc-ghost.oc-mark-arc') as SVGElement;
    expect(ghost).toBeTruthy();
    expect(ghost.getAttribute('data-key')).toBeNull();

    runToCompletion();
    expect(svg.querySelector('.oc-ghost.oc-mark-arc')).toBeNull();
  });

  it('an added slice fades in from a collapsed sweep', () => {
    const without = donutSpec(STATUS_A.filter((d) => d.status !== 'Down'));
    const withDown = donutSpec(STATUS_A);
    const layoutA = compile(without);
    const layoutB = compile(withDown);

    const container = createContainer();
    const svg = renderChartSVG(layoutB, container) as SVGSVGElement;
    const entering = svg.querySelector('.oc-mark-arc[data-key="Down"]') as SVGElement;
    expect(entering).toBeTruthy();

    runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {},
    });

    // Enter starts invisible, then lands visible on the exact rendered path.
    expect(entering.style.opacity).toBe('0');
    runToCompletion();
    expect(entering.style.opacity).not.toBe('0');
  });

  it('snapshot captures intermediate arc geometry including the center', () => {
    const layoutA = compile(donutSpec(STATUS_A));
    const layoutB = compile(donutSpec(STATUS_B));

    const container = createContainer();
    const svg = renderChartSVG(layoutB, container) as SVGSVGElement;

    const handle = runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {},
    });

    pumpRaf(0);
    pumpRaf(250);

    const snap = handle.snapshot();
    const arcs = (layout: ChartLayout) =>
      new Map(layout.marks.flatMap((m) => (m.type === 'arc' ? [[m.key, m] as const] : [])));
    const prev = arcs(layoutA);
    const next = arcs(layoutB);
    const captured = [...snap].flatMap(([key, geom]) =>
      geom.type === 'arc' ? [[key, geom] as const] : [],
    );
    expect([...snap.keys()]).toEqual(['Healthy', 'Degraded', 'Down']);
    expect(captured.map(([key]) => key)).toEqual([...snap.keys()]);
    for (const [key, geom] of captured) {
      const from = prev.get(key)!;
      const to = next.get(key)!;
      expect(geom, key).toMatchObject({
        cx: to.center.x,
        cy: to.center.y,
        innerRadius: to.innerRadius,
        outerRadius: to.outerRadius,
      });
      for (const angle of ['startAngle', 'endAngle'] as const) {
        const [lo, hi] = [from[angle], to[angle]].sort((a, b) => a - b);
        expect(geom[angle], `${key} ${angle}`).toBeGreaterThanOrEqual(lo);
        expect(geom[angle], `${key} ${angle}`).toBeLessThanOrEqual(hi);
      }
    }
    // Healthy shrinks from 24/30 to 20/30 of the circle; mid-flight it is neither.
    const healthy = captured.find(([key]) => key === 'Healthy')![1];
    expect(healthy.endAngle).toBeLessThan(prev.get('Healthy')!.endAngle);
    expect(healthy.endAngle).toBeGreaterThan(next.get('Healthy')!.endAngle);

    handle.cancel();
  });

  it('A -> B -> interrupt at ~50% -> C -> complete -> equals fresh render of C', () => {
    const STATUS_C = [
      { status: 'Healthy', services: 16 },
      { status: 'Degraded', services: 10 },
      { status: 'Down', services: 4 },
    ];
    const specA = noEnter(donutSpec(STATUS_A));
    const specB = noEnter(donutSpec(STATUS_B));
    const specC = noEnter(donutSpec(STATUS_C));

    // Use createChart so update() handles snapshot plumbing
    const container = createContainer();
    const chart = createChart(container, specA);

    chart.update(specB);
    expect(rafCallbacks.size).toBeGreaterThan(0);

    pumpRaf(0);
    pumpRaf(250); // ~50% into the B transition

    chart.update(specC);
    pumpRaf(0);
    pumpRaf(2000);

    const svg = container.querySelector('svg') as SVGSVGElement;
    const transitioned = extractPathD(svg, 'oc-mark-arc');

    const { svg: freshSvg } = compileAndRender(specC);
    const fresh = extractPathD(freshSvg, 'oc-mark-arc');

    expect([...transitioned.keys()].sort()).toEqual([...fresh.keys()].sort());
    for (const [key, tPath] of transitioned) {
      expect(tPath).toBe(fresh.get(key));
    }

    // No ghost elements remain
    expect(svg.querySelectorAll('.oc-ghost').length).toBe(0);

    chart.destroy();
  });
});

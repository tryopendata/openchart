/**
 * Point mark transitions for scatter, bubble and beeswarm layouts: keyed
 * identity, radius and position tweens, exit ghosts and entering fades.
 */

import type { BeeswarmEncoding, ChartLayout, ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { renderChartSVG } from '../svg-renderer';
import { canTransition, canTransitionSpecShape, runTransition } from '../transition';
import {
  compile,
  passingGateArgs,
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
// Scatter/dot (point) chart transitions
// ---------------------------------------------------------------------------

/** Build a scatter chart spec with animation enabled. */
function scatterSpec(
  data: Array<{ x: number; y: number; size?: number }>,
  hasSize = false,
): ChartSpec {
  return {
    animation: true,
    mark: 'point',
    data,
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
      ...(hasSize ? { size: { field: 'size', type: 'quantitative' as const } } : {}),
    },
  };
}

describe('scatter chart transitions', () => {
  it('canTransition passes for point mark type', () => {
    // Need 3+ points with different values so geometry actually changes
    // (2 points always map to domain extremes producing identical pixel positions)
    const specA = scatterSpec([
      { x: 10, y: 20 },
      { x: 30, y: 40 },
      { x: 50, y: 60 },
    ]);
    const specB = scatterSpec([
      { x: 10, y: 50 },
      { x: 30, y: 30 },
      { x: 50, y: 70 },
    ]);
    expect(canTransition(passingGateArgs(specA, specB))).toBe(true);
  });

  it('y-swap between same-x points tweens without identity swap (encoding.key)', () => {
    // Two points share x and trade y values. The update also lists them in the
    // other order, so only encoding.key (not row order) keeps each identity.
    const encoding = {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
      key: { field: 'id', type: 'nominal' },
    } as const;
    const specA: ChartSpec = {
      animation: true,
      mark: 'point',
      data: [
        { id: 'a', x: 50, y: 20 },
        { id: 'b', x: 50, y: 80 },
      ],
      encoding,
    };
    const specB: ChartSpec = {
      animation: true,
      mark: 'point',
      data: [
        { id: 'b', x: 50, y: 20 },
        { id: 'a', x: 50, y: 80 },
      ],
      encoding,
    };

    const layoutA = compile(specA);
    const layoutB = compile(specB);
    const points = (layout: ChartLayout) =>
      layout.marks.flatMap((m) => (m.type === 'point' ? [[m.key, m.cy] as const] : []));
    const prevCy = new Map(points(layoutA));
    const next = points(layoutB);
    expect([...prevCy.keys()]).toEqual(['a', 'b']);
    expect(next.map(([key]) => key)).toEqual(['b', 'a']);
    expect(prevCy.get('a')).toBe(new Map(next).get('b'));
    expect(prevCy.get('a')).not.toBe(new Map(next).get('a'));

    const container = createContainer();
    const svg = renderChartSVG(layoutB, container) as SVGSVGElement;
    const circleCy = () =>
      [...svg.querySelectorAll('circle.oc-mark-point')].map((el) => [
        el.getAttribute('data-key'),
        Number(el.getAttribute('cy')),
      ]);

    runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {},
    });
    // Each point starts where the same id was, so both travel the full swap.
    expect(circleCy()).toEqual(next.map(([key]) => [key, prevCy.get(key)]));

    runToCompletion();
    expect(circleCy()).toEqual(next);
  });

  it('bubble r tween lands exactly on final value', () => {
    // Three sizes so the middle radius moves; the size scale pins the extremes.
    const specA = scatterSpec(
      [
        { x: 10, y: 20, size: 5 },
        { x: 30, y: 40, size: 10 },
        { x: 50, y: 60, size: 20 },
      ],
      true,
    );
    const specB = scatterSpec(
      [
        { x: 10, y: 20, size: 5 },
        { x: 30, y: 40, size: 18 },
        { x: 50, y: 60, size: 20 },
      ],
      true,
    );

    const layoutA = compile(specA);
    const layoutB = compile(specB);
    const radii = (layout: ChartLayout) =>
      layout.marks.flatMap((m) => (m.type === 'point' ? [[m.key, m.r] as const] : []));
    const prevR = new Map(radii(layoutA));
    const nextR = radii(layoutB);
    expect(nextR.map(([key]) => key)).toEqual(['10', '30', '50']);
    expect(prevR.get('30')).not.toBe(new Map(nextR).get('30'));

    const container = createContainer();
    const svg = renderChartSVG(layoutB, container) as SVGSVGElement;
    const circleR = () =>
      [...svg.querySelectorAll('circle.oc-mark-point')].map((el) => [
        el.getAttribute('data-key'),
        Number(el.getAttribute('r')),
      ]);

    runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {},
    });
    // The moving radius starts from its previous size.
    expect(circleR()).toEqual(nextR.map(([key, r]) => [key, key === '30' ? prevR.get(key) : r]));

    runToCompletion();
    expect(circleR()).toEqual(nextR);
  });

  it('scatter round-trip: add/remove', () => {
    const specA = scatterSpec([
      { x: 10, y: 20 },
      { x: 30, y: 40 },
      { x: 50, y: 60 },
    ]);
    const specB = scatterSpec([
      { x: 10, y: 50 },
      { x: 30, y: 30 },
      { x: 50, y: 70 },
      { x: 70, y: 90 },
    ]);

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

    // No ghost elements remain
    expect(svg.querySelectorAll('.oc-ghost').length).toBe(0);

    // Every next-layout point is present, by key, at its final position.
    const expected = layoutB.marks.flatMap((m) =>
      m.type === 'point' ? [[m.key, String(m.cx), String(m.cy)]] : [],
    );
    expect(expected.map(([key]) => key)).toEqual(['10', '30', '50', '70']);
    expect(
      [...svg.querySelectorAll('circle.oc-mark-point')].map((el) => [
        el.getAttribute('data-key'),
        el.getAttribute('cx'),
        el.getAttribute('cy'),
      ]),
    ).toEqual(expected);
  });
});

// ---------------------------------------------------------------------------
// Beeswarm transitions
// ---------------------------------------------------------------------------

/** Build a keyed beeswarm spec (entrance off so update() can transition). */
function beeswarmStep(
  values: Record<string, number>,
  channels: Partial<Pick<BeeswarmEncoding, 'key' | 'facet' | 'row' | 'column'>> = {},
): ChartSpec {
  return {
    animation: { enter: false },
    mark: 'beeswarm',
    data: Object.entries(values).map(([state, coverage]) => ({ state, coverage })),
    encoding: {
      x: { field: 'coverage', type: 'quantitative' },
      key: { field: 'state', type: 'nominal' },
      ...channels,
    },
  };
}

const SWARM_A = { TX: 91, CA: 96, FL: 90.5, NY: 97, WA: 93, OR: 88, ID: 86.5, UT: 89 };
const SWARM_B = { TX: 88, CA: 95.5, FL: 89, NY: 96.8, WA: 90, OR: 85, ID: 84, UT: 87 };

describe('beeswarm transitions', () => {
  it('canTransitionSpecShape passes for beeswarm and rejects a changed key field', () => {
    const specA = beeswarmStep(SWARM_A);
    const specB = beeswarmStep(SWARM_B);
    expect(canTransitionSpecShape(specA, specB)).toBe(true);

    const rekeyed = beeswarmStep(SWARM_B, { key: { field: 'other', type: 'nominal' } });
    expect(canTransitionSpecShape(specA, rekeyed)).toBe(false);
  });

  it('canTransitionSpecShape rejects a changed facet/row/column field', () => {
    const specA = beeswarmStep(SWARM_A);
    for (const channel of ['facet', 'row', 'column'] as const) {
      const refaceted = beeswarmStep(SWARM_B, { [channel]: { field: 'state', type: 'nominal' } });
      expect(canTransitionSpecShape(specA, refaceted), channel).toBe(false);
    }
  });

  it('canTransition passes end to end for a keyed beeswarm update', () => {
    expect(canTransition(passingGateArgs(beeswarmStep(SWARM_A), beeswarmStep(SWARM_B)))).toBe(true);
  });

  it('a matched dot tweens from prev to next position on the value axis', () => {
    const specA = beeswarmStep(SWARM_A);
    const specB = beeswarmStep(SWARM_B);
    const layoutA = compile(specA);
    const layoutB = compile(specB);

    // Render from layoutB as mount.ts does, then transition from layoutA.
    const container = createContainer();
    const svg = renderChartSVG(layoutB, container) as SVGSVGElement;
    const sampled = svg.querySelector('circle.oc-mark-point[data-key="TX"]') as SVGCircleElement;
    expect(sampled).toBeTruthy();
    const finalCx = sampled.getAttribute('cx');
    const startCx = (
      layoutA.marks.find((m) => m.type === 'point' && m.key === 'TX') as { cx: number }
    ).cx;
    // Guard the fixture: a dot that does not move proves nothing.
    expect(Number(finalCx)).not.toBeCloseTo(startCx, 1);

    runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {},
    });

    // t=0 rewinds to the from-state...
    pumpRaf(0);
    expect(Number(sampled.getAttribute('cx'))).toBeCloseTo(startCx, 1);

    // ...mid-flight sits strictly between from and to...
    pumpRaf(250);
    const midCx = Number(sampled.getAttribute('cx'));
    expect(midCx).not.toBeCloseTo(startCx, 1);
    expect(midCx).not.toBeCloseTo(Number(finalCx), 1);

    // ...and it lands exactly on the rendered geometry.
    pumpRaf(2000);
    expect(sampled.getAttribute('cx')).toBe(finalCx);
  });

  it('a matched dot never gets style.opacity written during the tween', () => {
    const specA = beeswarmStep(SWARM_A);
    const specB = beeswarmStep(SWARM_B);
    const layoutA = compile(specA);
    const layoutB = compile(specB);

    const container = createContainer();
    const svg = renderChartSVG(layoutB, container) as SVGSVGElement;
    const sampled = svg.querySelector('circle.oc-mark-point[data-key="TX"]') as SVGCircleElement;

    runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {},
    });

    pumpRaf(0);
    expect(sampled.style.opacity).toBe('');
    pumpRaf(250);
    expect(sampled.style.opacity).toBe('');
    pumpRaf(2000);
    expect(sampled.style.opacity).toBe('');
  });

  it('an exiting dot becomes a compliant ghost that is removed on completion', () => {
    const specA = beeswarmStep(SWARM_A);
    const { OR: _dropped, ...remaining } = SWARM_B;
    const specB = beeswarmStep(remaining);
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

    // Ghosts are added before the first rAF.
    const ghosts = svg.querySelectorAll('circle.oc-ghost');
    expect(ghosts.length).toBe(1);
    const ghost = ghosts[0] as SVGCircleElement;
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    expect(ghost.getAttribute('pointer-events')).toBe('none');
    expect(ghost.hasAttribute('data-key')).toBe(false);

    pumpRaf(0);
    pumpRaf(250);
    expect(Number(ghost.style.opacity)).toBeLessThan(1);

    pumpRaf(2000);
    expect(svg.querySelectorAll('.oc-ghost').length).toBe(0);
  });

  it('an entering dot fades in from opacity 0', () => {
    const specA = beeswarmStep(SWARM_A);
    const specB = beeswarmStep({ ...SWARM_B, NM: 92 });
    const layoutA = compile(specA);
    const layoutB = compile(specB);

    const container = createContainer();
    const svg = renderChartSVG(layoutB, container) as SVGSVGElement;
    const entering = svg.querySelector('circle.oc-mark-point[data-key="NM"]') as SVGCircleElement;
    expect(entering).toBeTruthy();

    runTransition({
      svg,
      prevLayout: layoutA,
      nextLayout: layoutB,
      animation: layoutB.animation!,
      onComplete: () => {},
    });

    // The synchronous from-state applies before the first rAF.
    expect(entering.style.opacity).toBe('0');

    runToCompletion();
    expect(entering.style.opacity).not.toBe('0');
  });
});

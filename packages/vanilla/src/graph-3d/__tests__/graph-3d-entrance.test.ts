/**
 * The mount entrance reveal and its interaction with hover and updates.
 *
 * Integration tests for the 3D renderer against mocked `three` and `3d-force-graph`. They assert
 * observable outcomes (what an accessor returns for a compiled node, what the handle reports, which
 * material carries which opacity) rather than mock call sequences, so a refactor inside the
 * adapter doesn't rewrite the suite.
 */

import type { GraphSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('three', async () => await import('./three-fake'));
vi.mock('three-spritetext', async () => await import('./spritetext-fake'));
vi.mock('3d-force-graph', async () => {
  const mod = await import('./force-graph-fake');
  return { default: mod.FakeForceGraph3D };
});

import { entranceOrder } from '../../graph/entrance';
import type { Node3D } from '../types';
import type { FakeForceGraph3D } from './force-graph-fake';
import {
  EDGES,
  linkObject,
  mount,
  NODES,
  nodeDatum,
  nodeGroup,
  nodeMaterial,
  useGraph3DFakes,
} from './graph-3d-mount.test-support';

useGraph3DFakes();

// ---------------------------------------------------------------------------
// Entrance choreography
// ---------------------------------------------------------------------------

describe('entrance', () => {
  /**
   * No `nodeOpacity` encoding, so every node's resting alpha is 1 and the
   * material opacity IS the entrance factor. `animation.hover` stays at its
   * default, which is deliberate: the emphasis tween and the entrance tween
   * both write `material.opacity`, and these tests are the guard that they
   * compose rather than fight.
   */
  function enterSpec(enter: Record<string, unknown> = {}): GraphSpec {
    return {
      type: 'graph',
      dimensions: 3,
      nodes: NODES,
      edges: EDGES,
      encoding: { nodeColor: { field: 'kind', type: 'nominal' }, nodeLabel: { field: 'label' } },
      animation: { enter: { duration: 1000, stagger: true, ...enter } },
    } as GraphSpec;
  }

  /** Longest possible offset with these fixtures: last node + the link beat. */
  const SPAN_MS = 1750;

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'Date',
        'performance',
        'requestAnimationFrame',
        'cancelAnimationFrame',
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function nodeScale(fake: FakeForceGraph3D, id: string): number {
    return (nodeGroup(fake, id).children[0] as unknown as { scale: { x: number } }).scale.x;
  }

  it('starts every node invisible and collapsed on the first painted frame', () => {
    const { fake } = mount(enterSpec());
    for (const id of ['a', 'b', 'c']) {
      expect(nodeMaterial(fake, id).opacity).toBe(0);
      expect(nodeScale(fake, id)).toBeCloseTo(0.01);
    }
    expect(linkObject(fake, 0).material.opacity).toBe(0);
  });

  it('reveals nodes in entranceOrder rank order', () => {
    const { fake } = mount(enterSpec());
    const rank = entranceOrder(NODES.map((n) => ({ id: n.id, x: 0, y: 0 })));
    // Offsets are 0/250/500ms. The registry's 'smooth' front-loads progress, so
    // a node's alpha saturates ~80ms into its window: sample while the second
    // node is mid-pop and the third hasn't started.
    vi.advanceTimersByTime(290);
    const byRank = [...rank.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id);
    const alphas = byRank.map((id) => nodeMaterial(fake, id).opacity);
    expect(alphas[0]).toBeGreaterThan(alphas[1]);
    expect(alphas[1]).toBeGreaterThan(alphas[2]);
  });

  it('lands every node and link at its target by the end of the span', () => {
    const { fake } = mount(enterSpec());
    vi.advanceTimersByTime(SPAN_MS + 64);
    for (const id of ['a', 'b', 'c']) {
      expect(nodeMaterial(fake, id).opacity).toBeCloseTo(1);
      expect(nodeScale(fake, id)).toBe(1);
    }
    expect(linkObject(fake, 0).material.opacity).toBeGreaterThan(0);
  });

  it('holds links back until after their endpoints', () => {
    const { fake } = mount(enterSpec());
    // 250ms is exactly the link beat, so no link has started while the
    // earliest node is already a quarter of the way through its pop.
    vi.advanceTimersByTime(240);
    expect(linkObject(fake, 0).material.opacity).toBe(0);
    expect(
      Math.max(...['a', 'b', 'c'].map((id) => nodeMaterial(fake, id).opacity)),
    ).toBeGreaterThan(0);
  });

  it('pulls the camera back and flies it in over the entrance window', () => {
    const { fake } = mount(enterSpec());
    vi.advanceTimersByTime(32);
    const first = fake.cameraPositionCalls[0];
    expect(first).toBeDefined();
    vi.advanceTimersByTime(SPAN_MS + 64);
    const last = fake.cameraPositionCalls[fake.cameraPositionCalls.length - 1];
    const dist = (c: typeof first): number =>
      Math.hypot(
        c.position.x - (c.lookAt?.x ?? 0),
        c.position.y - (c.lookAt?.y ?? 0),
        c.position.z - (c.lookAt?.z ?? 0),
      );
    // The cloud never moves in this fake, so the whole difference is the
    // entrance standoff multiplier easing 1.6 -> 1.
    expect(dist(first) / dist(last)).toBeGreaterThan(1.5);
    expect(dist(first) / dist(last)).toBeLessThanOrEqual(1.6);
  });

  it('reveals the whole graph as one when stagger is off', () => {
    const { fake } = mount(enterSpec({ stagger: false }));
    vi.advanceTimersByTime(600);
    const alphas = ['a', 'b', 'c'].map((id) => nodeMaterial(fake, id).opacity);
    expect(new Set(alphas).size).toBe(1);
    expect(alphas[0]).toBeGreaterThan(0);
  });

  it('snaps to full opacity and scale under reduced motion', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    const { fake } = mount(enterSpec());
    for (const id of ['a', 'b', 'c']) {
      expect(nodeMaterial(fake, id).opacity).toBeCloseTo(1);
      expect(nodeScale(fake, id)).toBe(1);
    }
  });

  it('snaps when suppressEntrance is set', () => {
    const { fake } = mount(enterSpec(), { suppressEntrance: true });
    for (const id of ['a', 'b', 'c']) {
      expect(nodeMaterial(fake, id).opacity).toBeCloseTo(1);
      expect(nodeScale(fake, id)).toBe(1);
    }
  });

  it('starts objects created after the entrance began at alpha 0 and collapsed', () => {
    // The library's digest is debounced, so the scene objects for a graph
    // mounted mid-frame are built AFTER `startEntrance()` has already run. They
    // have to pick up the entrance state rather than flash in at full alpha.
    const { fake } = mount(enterSpec(), undefined, false);
    expect(fake.scene().children).toHaveLength(0);

    fake.flush();
    for (const id of ['a', 'b', 'c']) {
      expect(nodeMaterial(fake, id).opacity).toBe(0);
      expect(nodeScale(fake, id)).toBeCloseTo(0.01);
    }
    expect(linkObject(fake, 0).material.opacity).toBe(0);
  });

  it('composes a hover with the entrance instead of fighting it', () => {
    // A snapping hover, so the assertion reads the composed value directly
    // rather than a point on the crossfade.
    const { fake } = mount({
      ...enterSpec(),
      animation: { enter: { duration: 1000, stagger: true }, hover: { duration: 0 } },
    } as GraphSpec);
    // 'c' starts at 250ms and its alpha saturates ~80ms later on the
    // registry's 'smooth' curve.
    vi.advanceTimersByTime(280);
    const entranceAlpha = ['a', 'b', 'c'].map((id) => nodeMaterial(fake, id).opacity);
    // Mid-entrance: 'c' is partway in, so its entrance factor is neither 0 nor 1.
    expect(entranceAlpha[2]).toBeGreaterThan(0);
    expect(entranceAlpha[2]).toBeLessThan(1);

    (fake.handlers.onNodeHover as (n: Node3D | null) => void)(nodeDatum(fake, 'a'));
    // 'c' is outside a's neighbourhood: its alpha is the dim factor TIMES its
    // entrance factor, not one of them replacing the other.
    expect(nodeMaterial(fake, 'c').opacity).toBeCloseTo(0.3 * entranceAlpha[2]);
    // The lit nodes keep the entrance factor they had, undimmed.
    expect(nodeMaterial(fake, 'a').opacity).toBeCloseTo(entranceAlpha[0]);

    // And the entrance still lands on top of the standing hover.
    vi.advanceTimersByTime(SPAN_MS);
    expect(nodeMaterial(fake, 'a').opacity).toBeCloseTo(1);
    expect(nodeMaterial(fake, 'c').opacity).toBeCloseTo(0.3);
  });

  // The staggered mount reveal is once-per-mount. A structural update runs the
  // much shorter enter fade over the ARRIVING marks only, so survivors are never
  // taken back to zero.
  it('never replays the mount reveal on update()', () => {
    const { instance, fake } = mount(enterSpec());
    vi.advanceTimersByTime(SPAN_MS + 64);
    instance.update({
      ...enterSpec(),
      nodes: [...NODES, { id: 'd', label: 'Delta', kind: 'lab', weight: 0.4, rel: 1 }],
    } as GraphSpec);
    fake.flush();

    for (const id of ['a', 'b', 'c']) {
      expect(nodeMaterial(fake, id).opacity).toBeCloseTo(1);
      expect(nodeScale(fake, id)).toBe(1);
    }
    // The one enterer fades in over `update.duration` (300ms by default) rather
    // than over the mount span.
    expect(nodeMaterial(fake, 'd').opacity).toBe(0);
    vi.advanceTimersByTime(400);
    expect(nodeMaterial(fake, 'd').opacity).toBeCloseTo(1);
    expect(nodeScale(fake, 'd')).toBe(1);
  });

  it('finishes an in-flight entrance rather than leaving nodes hidden on update()', () => {
    const { instance, fake } = mount(enterSpec());
    vi.advanceTimersByTime(100);
    instance.update(enterSpec());
    for (const id of ['a', 'b', 'c']) {
      expect(nodeMaterial(fake, id).opacity).toBeCloseTo(1);
      expect(nodeScale(fake, id)).toBe(1);
    }
  });
});

/**
 * Label ranking and sprites, and node and edge tooltips.
 *
 * Integration tests for the 3D renderer against mocked `three` and `3d-force-graph`. They assert
 * observable outcomes (what an accessor returns for a compiled node, what the handle reports, which
 * material carries which opacity) rather than mock call sequences, so a refactor inside the
 * adapter doesn't rewrite the suite.
 */

import type { GraphSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it, vi } from 'vitest';

vi.mock('three', async () => await import('./three-fake'));
vi.mock('three-spritetext', async () => await import('./spritetext-fake'));
vi.mock('3d-force-graph', async () => {
  const mod = await import('./force-graph-fake');
  return { default: mod.FakeForceGraph3D };
});

import { LABEL_BUDGET_3D } from '../labels';
import type { Link3D, Node3D } from '../types';
import { mount, nodeDatum, nodeGroup, spec, useGraph3DFakes } from './graph-3d-mount.test-support';

useGraph3DFakes();

describe('labels', () => {
  it('always shows forced labels and re-ranks the rest by camera distance', () => {
    const { fake } = mount(
      spec({ seedNode: 'c', nodeOverrides: { a: { alwaysShowLabel: true } } }),
    );
    (fake.handlers.onEngineTick as () => void)();
    const sprite = (id: string) =>
      nodeGroup(fake, id).children[1] as unknown as { visible: boolean };
    expect(sprite('a').visible).toBe(true);
    expect(sprite('c').visible).toBe(true);
  });

  it('scales visible labels toward a constant on-screen size', () => {
    const { fake } = mount();
    (fake.handlers.onEngineTick as () => void)();
    const cam = fake.camera().position;
    const measure = (id: string) => {
      const datum = nodeDatum(fake, id);
      const sprite = nodeGroup(fake, id).children[1] as unknown as {
        visible: boolean;
        scale: { y: number };
      };
      return {
        dist: Math.hypot((datum.x ?? 0) - cam.x, (datum.y ?? 0) - cam.y, (datum.z ?? 0) - cam.z),
        scale: sprite.scale.y,
      };
    };
    const a = measure('a');
    const b = measure('b');
    // Farther node, larger sprite: the two cancel out on screen.
    const [near, far] = a.dist <= b.dist ? [a, b] : [b, a];
    expect(far.scale).toBeGreaterThan(near.scale);
    expect(far.scale / near.scale).toBeCloseTo(far.dist / near.dist, 1);
  });

  it('declutters labels that would overlap on screen', () => {
    const { fake } = mount();
    // Stack every node on the same projected point: only the first label in the
    // ranking can hold that box.
    for (const n of fake.graph.nodes as unknown as Node3D[]) {
      n.x = 0;
      n.y = 0;
      n.z = 0;
    }
    (fake.handlers.onEngineTick as () => void)();
    const shown = (['a', 'b', 'c'] as const).filter(
      (id) =>
        (nodeGroup(fake, id).children[1] as unknown as { visible: boolean } | undefined)?.visible,
    );
    expect(shown).toHaveLength(1);
  });

  it('shows every forced label even when their screen boxes overlap', () => {
    const { fake } = mount(
      spec({ nodeOverrides: { a: { alwaysShowLabel: true }, b: { alwaysShowLabel: true } } }),
    );
    for (const n of fake.graph.nodes as unknown as Node3D[]) {
      n.x = 0;
      n.y = 0;
      n.z = 0;
    }
    (fake.handlers.onEngineTick as () => void)();
    const shown = (['a', 'b', 'c'] as const).filter(
      (id) =>
        (nodeGroup(fake, id).children[1] as unknown as { visible: boolean } | undefined)?.visible,
    );
    expect(shown).toEqual(['a', 'b']);
  });

  it('builds sprites only for labels that win a slot', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({
      id: `n${i}`,
      label: `Node ${i}`,
      kind: 'lab',
      weight: 1,
      rel: 1,
    }));
    const { fake } = mount(
      spec({
        nodes: many,
        edges: [{ source: 'n0', target: 'n1', confidence: 1 }],
      }),
    );
    (fake.handlers.onEngineTick as () => void)();
    const withSprite = many.filter((n) => nodeGroup(fake, n.id).children.length > 1);
    // A sprite per node costs a third of the frame budget at scale, so only the
    // budgeted labels ever exist.
    expect(withSprite.length).toBeLessThanOrEqual(LABEL_BUDGET_3D);
    expect(withSprite.length).toBeLessThan(many.length);
  });

  // Unlabelled nodes used to be ranked alongside labelled ones, so a graph
  // where most nodes have no label spent the whole budget on nodes that could
  // never draw anything and the few real labels dropped out.
  it('never spends label budget on nodes with no compiled label', () => {
    const LABELLED = 5;
    const nodes = Array.from({ length: 50 }, (_, i) => ({
      id: `n${i}`,
      // Only the last few carry a label; the rest outrank them on priority, so
      // under the old ranking they would fill all 40 slots first.
      ...(i >= 50 - LABELLED ? { label: `Node ${i}` } : {}),
      prio: i >= 50 - LABELLED ? 0 : 1,
      kind: 'lab',
      weight: 1,
      rel: 1,
    }));
    const { fake } = mount(
      spec({
        nodes,
        edges: [{ source: 'n0', target: 'n1', confidence: 1 }],
        encoding: {
          nodeColor: { field: 'kind', type: 'nominal' },
          nodeLabel: { field: 'label' },
          nodeLabelPriority: { field: 'prio', type: 'quantitative' },
        },
      } as Partial<GraphSpec>),
    );
    // Spread the cloud so the screen-space declutter never fires.
    (fake.graph.nodes as unknown as Node3D[]).forEach((n, i) => {
      n.x = i * 1000;
      n.y = 0;
      n.z = 0;
    });
    (fake.handlers.onEngineTick as () => void)();

    const labelledIds = nodes.filter((n) => n.label).map((n) => n.id);
    expect(labelledIds).toHaveLength(LABELLED);
    for (const id of labelledIds) {
      const sprite = nodeGroup(fake, id).children[1] as unknown as { visible: boolean } | undefined;
      expect(sprite?.visible, `${id} label should be visible`).toBe(true);
    }
  });

  it('shows the hovered node label even when the budget is full', () => {
    const { fake } = mount();
    (fake.handlers.onNodeHover as (n: Node3D | null) => void)(nodeDatum(fake, 'b'));
    const sprite = nodeGroup(fake, 'b').children[1] as unknown as { visible: boolean };
    expect(sprite.visible).toBe(true);
  });
});

describe('tooltips', () => {
  it('anchors a node tooltip at the projected node position', () => {
    const { fake, container } = mount();
    (fake.handlers.onNodeHover as (n: Node3D | null) => void)(nodeDatum(fake, 'a'));
    const tooltip = container.querySelector('.oc-tooltip') as HTMLElement;
    expect(tooltip.style.display).toBe('block');
    expect(tooltip.textContent).toContain('Alpha');
  });

  it('fires onEdgeHover with the edge data and clears it on leave', () => {
    const onEdgeHover = vi.fn();
    const { fake } = mount(spec(), { onEdgeHover });
    const hover = fake.handlers.onLinkHover as (l: Link3D | null) => void;
    hover(fake.graph.links[0] as unknown as Link3D);
    expect(onEdgeHover).toHaveBeenLastCalledWith(expect.objectContaining({ confidence: 0.9 }));
    hover(null);
    expect(onEdgeHover).toHaveBeenLastCalledWith(null);
  });

  it('lets a node hover own the tooltip over an edge hover', () => {
    const onEdgeHover = vi.fn();
    const { fake } = mount(spec(), { onEdgeHover });
    (fake.handlers.onNodeHover as (n: Node3D | null) => void)(nodeDatum(fake, 'a'));
    (fake.handlers.onLinkHover as (l: Link3D | null) => void)(
      fake.graph.links[0] as unknown as Link3D,
    );
    expect(onEdgeHover).not.toHaveBeenCalled();
  });

  it('shows an edge tooltip from the compiled edge', () => {
    const { fake, container } = mount();
    (fake.handlers.onLinkHover as (l: Link3D | null) => void)(
      fake.graph.links[0] as unknown as Link3D,
    );
    const tooltip = container.querySelector('.oc-tooltip') as HTMLElement;
    expect(tooltip.style.display).toBe('block');
  });

  it('routes through a custom formatter', () => {
    const formatter = vi.fn(() => 'custom text');
    const { fake, container } = mount(spec(), { tooltip: { formatter } });
    (fake.handlers.onNodeHover as (n: Node3D | null) => void)(nodeDatum(fake, 'a'));
    expect(formatter).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'node' }),
      expect.anything(),
    );
    expect((container.querySelector('.oc-tooltip') as HTMLElement).textContent).toBe('custom text');
  });

  it('re-anchors on every tick without re-running the formatter', () => {
    const formatter = vi.fn(() => 'custom text');
    const { fake, container } = mount(spec(), { tooltip: { formatter } });
    (fake.handlers.onNodeHover as (n: Node3D | null) => void)(nodeDatum(fake, 'a'));
    expect(formatter).toHaveBeenCalledTimes(1);

    // The node moves under a still pointer while the layout settles, so the
    // tooltip has to follow it -- but the content has not changed.
    const tick = fake.handlers.onEngineTick as () => void;
    for (let i = 0; i < 20; i++) tick();
    fake.controls().emit('change');

    expect(formatter).toHaveBeenCalledTimes(1);
    const tooltip = container.querySelector('.oc-tooltip') as HTMLElement;
    expect(tooltip.style.display).toBe('block');
    expect(tooltip.textContent).toBe('custom text');
  });

  it('re-renders when the hover moves to a different node', () => {
    const formatter = vi.fn((ctx: { data: Record<string, unknown> }) => String(ctx.data.label));
    const { fake, container } = mount(spec(), { tooltip: { formatter } });
    const hover = fake.handlers.onNodeHover as (n: Node3D | null) => void;
    hover(nodeDatum(fake, 'a'));
    hover(nodeDatum(fake, 'b'));
    expect(formatter).toHaveBeenCalledTimes(2);
    expect((container.querySelector('.oc-tooltip') as HTMLElement).textContent).toBe('Beta');
  });

  it('closes the tooltip for good when the formatter suppresses an item', () => {
    const formatter = vi.fn(() => null);
    const { fake, container } = mount(spec(), { tooltip: { formatter } });
    (fake.handlers.onNodeHover as (n: Node3D | null) => void)(nodeDatum(fake, 'a'));

    // A suppressed item must clear the open-tooltip bookkeeping too: with it
    // left set, the tick path takes the reposition fast path and `move()`
    // would put the element back on screen.
    const tick = fake.handlers.onEngineTick as () => void;
    for (let i = 0; i < 5; i++) tick();

    expect(formatter).toHaveBeenCalledTimes(1);
    expect((container.querySelector('.oc-tooltip') as HTMLElement).style.display).toBe('none');
  });

  it('creates no tooltip manager when tooltip is false', () => {
    const { container } = mount(spec(), { tooltip: false });
    expect(container.querySelector('.oc-tooltip')).toBeNull();
  });
});

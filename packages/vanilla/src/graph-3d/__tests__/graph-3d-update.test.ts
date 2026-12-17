/**
 * Data replacement through update(), with and without transitions.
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

import { createGraph3D } from '../index';
import type { Link3D } from '../types';
import type { FakeForceGraph3D } from './force-graph-fake';
import {
  EDGES,
  linkObject,
  mount,
  NODES,
  nodeDatum,
  nodeGroup,
  nodeMaterial,
  spec,
  useGraph3DFakes,
} from './graph-3d-mount.test-support';
import { allocations } from './three-fake';

useGraph3DFakes();

describe('update', () => {
  it('carries x/y/z and velocities across a structural change', () => {
    const { instance, fake } = mount();
    const a = nodeDatum(fake, 'a');
    a.x = 11;
    a.y = 22;
    a.z = 33;
    a.vx = 1;
    a.vy = 2;
    a.vz = 3;

    instance.update(
      spec({ nodes: [...NODES, { id: 'd', label: 'Delta', kind: 'lab', weight: 0.4, rel: 1 }] }),
    );

    const carried = nodeDatum(fake, 'a');
    expect([carried.x, carried.y, carried.z]).toEqual([11, 22, 33]);
    expect([carried.vx, carried.vy, carried.vz]).toEqual([1, 2, 3]);
  });

  it('spawns entering nodes with a deterministic non-zero z', () => {
    const { instance, fake } = mount();
    instance.update(
      spec({ nodes: [...NODES, { id: 'd', label: 'Delta', kind: 'lab', weight: 0.4, rel: 1 }] }),
    );
    const entered = nodeDatum(fake, 'd');
    expect(entered.z).not.toBe(0);
    expect(Number.isFinite(entered.z)).toBe(true);
  });

  // Edge indices are renumbered by every structural update, so an active edge
  // hover always drops. A host that opened something on hover needs the close.
  it('emits onEdgeHover(null) when an update drops the hovered edge', () => {
    const onEdgeHover = vi.fn();
    const { instance, fake } = mount(spec(), { onEdgeHover });
    (fake.handlers.onLinkHover as (l: Link3D | null) => void)(
      fake.graph.links[0] as unknown as Link3D,
    );
    expect(onEdgeHover).toHaveBeenCalledWith(expect.anything());
    onEdgeHover.mockClear();

    instance.update(
      spec({ nodes: [...NODES, { id: 'd', label: 'Delta', kind: 'lab', weight: 0.4, rel: 1 }] }),
    );

    expect(onEdgeHover).toHaveBeenCalledWith(null);
  });

  it('never touches graphData for a visual-only change', () => {
    const { instance, fake } = mount();
    const before = fake.graph;
    instance.update(spec({ chrome: { title: 'New title' } }));
    expect(fake.graph).toBe(before);
    expect(document.querySelector('.oc-title')?.textContent).toBe('New title');
  });

  it('drops scene objects for nodes that left', () => {
    const { instance, fake } = mount();
    instance.update(spec({ nodes: NODES.slice(0, 2), edges: [EDGES[0]] }));
    expect(fake.graph.nodes).toHaveLength(2);
    expect(nodeDatum(fake, 'c')).toBeUndefined();
  });

  it.each([
    null,
    undefined,
    'x',
    [],
  ])('rejects a non-object root %j without inventing dimensions', (bad) => {
    const input = bad as unknown as GraphSpec;
    const error = expect.objectContaining({
      code: 'INVALID_SPEC',
      errors: [expect.objectContaining({ code: 'INVALID_TYPE', path: '' })],
    });
    const host = document.createElement('div');
    expect(() => createGraph3D(host, input)).toThrow(error);
    expect(host.innerHTML).toBe('');
    const { container, instance } = mount(spec({ chrome: { title: 'Kept' } }));
    try {
      const before = container.innerHTML;
      expect(() => instance.update(input)).toThrow(error);
      expect(container.innerHTML).toBe(before);
      instance.update(spec({ chrome: { title: 'Retry' } }));
      expect(container.querySelector('.oc-title')?.textContent).toBe('Retry');
    } finally {
      instance.destroy();
    }
  });

  it('keeps the implicit third dimension on rejected updates and valid retries', () => {
    const { dimensions: _dimensions, ...input } = spec({ chrome: { title: 'First' } });
    const { container, instance } = mount(input);
    const invalid = { ...input, animation: { enter: { stagger: { delay: 5 } } } };
    expect(() => instance.update(invalid as unknown as GraphSpec)).toThrow(
      '/animation/enter/stagger',
    );
    expect(container.querySelector('.oc-title')?.textContent).toBe('First');
    const retry = { ...input, chrome: { title: 'Retry' } };
    instance.update(retry);
    expect(container.querySelector('.oc-title')?.textContent).toBe('Retry');
    expect(retry).not.toHaveProperty('dimensions');
    instance.destroy();
    expect(container.textContent).toBe('');
  });

  it('warns and no-ops when the new spec is not 3D', () => {
    const onWarn = vi.fn();
    const { instance, fake } = mount(spec(), { onWarn });
    const before = fake.graph;
    instance.update(spec({ dimensions: 2 }));
    expect(onWarn).toHaveBeenCalledWith(expect.stringContaining('dimensions'));
    expect(fake.graph).toBe(before);
  });

  it('keeps surviving nodes bound to their scene objects across a structural change', () => {
    const { instance, fake } = mount();
    const groupBefore = nodeGroup(fake, 'a');

    instance.update(spec({ nodes: NODES.slice(0, 2), edges: [EDGES[0]] }));
    fake.flush();

    // The digest binds by datum IDENTITY. A fresh datum literal for a survivor
    // would make the digest hand the cached group to the new datum and then run
    // the remove hook for the old one on that same group, taking the survivor
    // out of the scene and out of the position tick loop.
    const datum = nodeDatum(fake, 'a') as unknown as Record<string, unknown>;
    expect(datum.__threeObj).toBe(groupBefore);
    expect(fake.scene().children).toContain(groupBefore);
    expect(fake.removedFromScene.has(groupBefore)).toBe(false);
    expect(fake.deallocated).not.toContain(groupBefore);
  });

  it('repaints a survivor whose compiled visuals changed in a structural update', () => {
    const { instance, fake } = mount();
    const material = nodeMaterial(fake, 'a') as unknown as { color: { value: string } };
    const group = nodeGroup(fake, 'a');
    const geometry = () =>
      (group.children[0] as unknown as { geometry: { parameters: { radius: number } } }).geometry
        .parameters.radius;
    const colorBefore = material.color.value;
    const radiusBefore = geometry();

    // 'a' survives but changes category and size, and 'd' enters, so the
    // change is structural: the cached group has to be repainted rather than
    // left on the old compiled node's fill and radius.
    instance.update(
      spec({
        nodes: [
          { id: 'a', label: 'Alpha', kind: 'dataset', weight: 0.15, rel: 1 },
          ...NODES.slice(1),
          { id: 'd', label: 'Delta', kind: 'lab', weight: 0.4, rel: 1 },
        ],
      }),
    );
    fake.flush();

    const datum = nodeDatum(fake, 'a');
    expect(material.color.value).not.toBe(colorBefore);
    expect(geometry()).not.toBe(radiusBefore);
    expect(material.color.value).toBe(datum.node.fill);
    expect(geometry()).toBe(datum.node.radius);
  });

  it('deallocates the scene object of a node that left', () => {
    const { instance, fake } = mount();
    const gone = nodeGroup(fake, 'c');

    instance.update(spec({ nodes: NODES.slice(0, 2), edges: [EDGES[0]] }));
    fake.flush();

    expect(fake.scene().children).not.toContain(gone);
    expect(fake.deallocated).toContain(gone);
  });

  it('carries positions across on the datum itself, without a copy step', () => {
    const { instance, fake } = mount();
    const before = nodeDatum(fake, 'a');
    before.x = 11;
    before.y = 22;
    before.z = 33;
    before.vx = 1;

    instance.update(spec({ nodes: NODES.slice(0, 2), edges: [EDGES[0]] }));

    // Same object, so nothing can be dropped on the way across.
    expect(nodeDatum(fake, 'a')).toBe(before);
    expect([before.x, before.y, before.z, before.vx]).toEqual([11, 22, 33, 1]);
  });

  it('updates link width and dash when the edge encoding changes', () => {
    // No edgeWidth encoding, so links are lines and edgeStyle owns the material.
    const lines = spec({
      encoding: { nodeColor: { field: 'kind', type: 'nominal' } },
    });
    const { instance, fake } = mount(lines);
    const before = linkObject(fake, 0);
    expect((before.material as unknown as { type: string }).type).toBe('LineBasicMaterial');

    instance.update(spec({ encoding: { edgeStyle: { field: 'confidence', type: 'nominal' } } }));
    fake.flush();

    const materials = [0, 1].map(
      (i) => (linkObject(fake, i).material as unknown as { type: string }).type,
    );
    expect(materials).toContain('LineDashedMaterial');
  });

  it('updates cylinder radius when the edgeWidth values change', () => {
    const { instance, fake } = mount();
    const radius = (i: number) =>
      (linkObject(fake, i).geometry as unknown as { parameters: { radiusTop: number } }).parameters
        .radiusTop;
    const before = radius(0);

    // Flip which edge is the heavy one: the compiled strokeWidths swap, so a
    // color-only refresh would leave both cylinders at their old radii.
    instance.update(
      spec({
        edges: [
          { source: 'a', target: 'b', confidence: 0.2 },
          { source: 'b', target: 'c', confidence: 0.9 },
        ],
      }),
    );
    fake.flush();

    expect(radius(0)).not.toBeCloseTo(before);
    expect(radius(0)).toBeLessThan(radius(1));
  });

  it('rebuilds link objects without reheating when the shape class flips', () => {
    const { instance, fake } = mount();
    // edgeWidth encoded -> cylinders.
    expect(linkObject(fake, 0).type).toBe('Mesh');
    const dataBefore = fake.graph;
    const callsBefore = fake.graphDataCalls;

    // Drop `edgeWidth` and nothing else: node sizing has to stay, or the
    // compiled collision radius changes and the update is a physics change
    // that legitimately reheats.
    instance.update(
      spec({
        encoding: {
          nodeColor: { field: 'kind', type: 'nominal' },
          nodeSize: { field: 'weight', type: 'quantitative' },
          nodeOpacity: { field: 'rel', type: 'quantitative' },
          nodeLabel: { field: 'label' },
        },
      }),
    );
    fake.flush();

    // A line cannot be a mesh in place, so the objects have to be rebuilt --
    // but re-setting `linkThreeObject` is enough for that, and `graphData()`
    // would restart the layout at alpha 1 for a purely visual change.
    expect(linkObject(fake, 0).type).toBe('Line');
    expect(fake.graphDataCalls).toBe(callsBefore);
    expect(fake.graph).toBe(dataBefore);
    // Lines are a thinner hit target than a cylinder.
    expect(fake.props.linkHoverPrecision).toBe(8);
  });

  it('re-runs an active search against the new nodes', () => {
    const { instance } = mount();
    instance.search('a');
    instance.update(
      spec({ nodes: [...NODES, { id: 'd', label: 'Ambient', kind: 'lab', weight: 0.4, rel: 1 }] }),
    );
    // 'Gamma' contains an 'a' too, so every node matches after the insert.
    expect(instance.getSearchMatches().sort()).toEqual(['a', 'b', 'c', 'd']);
  });
});

// ---------------------------------------------------------------------------
// Structural update choreography
// ---------------------------------------------------------------------------

describe('update transitions', () => {
  /**
   * Choreography on, hover crossfade off: the emphasis pass and the enter fade
   * both write `material.opacity`, and only the second one is under test here.
   */
  function movingSpec(overrides: Partial<GraphSpec> = {}): GraphSpec {
    return {
      ...spec({ animation: { hover: false } as GraphSpec['animation'] }),
      ...overrides,
    } as GraphSpec;
  }

  const EXTRA = { id: 'd', label: 'Delta', kind: 'lab', weight: 0.4, rel: 1 };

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

  it('runs no synchronous warmup on a structural update, and restores the budget on stop', () => {
    const { instance, fake } = mount();
    const budgeted = fake.props.warmupTicks as number;
    expect(budgeted).toBeGreaterThan(0);

    instance.update(spec({ nodes: [...NODES, EXTRA] }));

    // The library runs warmupTicks in one blocking loop inside its digest, which
    // is the single-frame snap the update path must not do.
    expect(fake.props.warmupTicks).toBe(0);
    (fake.handlers.onEngineStop as () => void)();
    expect(fake.props.warmupTicks).toBe(budgeted);
  });

  it('suppresses the center force for the update cooldown and restores it on stop', () => {
    const { instance, fake } = mount();
    expect(fake.d3Force('center')).toBeDefined();

    instance.update(spec({ nodes: [...NODES, EXTRA] }));
    expect(fake.d3Force('center')).toBeUndefined();

    (fake.handlers.onEngineStop as () => void)();
    expect(fake.d3Force('center')).toBeDefined();
  });

  it('damps the impulse for the cooldown instead of reheating at full energy', () => {
    const { instance, fake } = mount();
    const resting = fake.props.d3VelocityDecay as number;

    instance.update(spec({ nodes: [...NODES, EXTRA] }));
    // `graphData()` always restarts at alpha 1, so the impulse is scaled from
    // the outside: a node keeps less of its velocity per tick.
    expect(fake.props.d3VelocityDecay as number).toBeGreaterThan(resting);

    (fake.handlers.onEngineStop as () => void)();
    expect(fake.props.d3VelocityDecay).toBe(resting);
  });

  it('reuses the scene object of a link between two survivors', () => {
    const { instance, fake } = mount();
    const before = linkObject(fake, 0);

    // 'c' leaves, so the b->c edge goes; a->b survives untouched.
    instance.update(spec({ nodes: NODES.slice(0, 2), edges: [EDGES[0]] }));
    fake.flush();

    expect(linkObject(fake, 0)).toBe(before);
    expect(fake.deallocated).not.toContain(before);
  });

  it('starts entering nodes collapsed and lands them by the end of update.duration', () => {
    const { instance, fake } = mount(movingSpec());
    instance.update(movingSpec({ nodes: [...NODES, EXTRA] }));
    fake.flush();

    expect(nodeMaterial(fake, 'd').opacity).toBe(0);
    expect(nodeScale(fake, 'd')).toBeCloseTo(0.01);
    // Survivors are pinned at full strength: only the arriving mark is shaped.
    expect(nodeMaterial(fake, 'a').opacity).toBeCloseTo(nodeDatum(fake, 'a').node.opacity);

    vi.advanceTimersByTime(400);
    expect(nodeMaterial(fake, 'd').opacity).toBeCloseTo(nodeDatum(fake, 'd').node.opacity);
    expect(nodeScale(fake, 'd')).toBe(1);
  });

  it('keeps a ghost of every departed mark on screen for exit.duration, then frees it', () => {
    const { instance, fake } = mount(movingSpec());
    const before = new Set(fake.scene().children);

    // 'c' and the b->c edge leave; nothing enters.
    instance.update(movingSpec({ nodes: NODES.slice(0, 2), edges: [EDGES[0]] }));
    fake.flush();

    const parked = fake.scene().children.filter((o) => !before.has(o));
    expect(parked).toHaveLength(2);
    const ghostGroup = parked.find((o) => o.type === 'Group');
    const ghostMaterial = (ghostGroup?.children[0] as unknown as { material: { opacity: number } })
      .material;
    expect(ghostMaterial.opacity).toBeGreaterThan(0);

    vi.advanceTimersByTime(400);
    expect(fake.scene().children.filter((o) => !before.has(o))).toEqual([]);
    expect(allocations.disposed.has(ghostMaterial as unknown as { dispose(): void })).toBe(true);
  });

  it('snaps instead of ghosting under reduced motion', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    } as unknown as MediaQueryList);
    const { instance, fake } = mount(movingSpec());
    const before = new Set(fake.scene().children);

    instance.update(movingSpec({ nodes: NODES.slice(0, 2), edges: [EDGES[0]] }));
    fake.flush();

    expect(fake.scene().children.filter((o) => !before.has(o))).toEqual([]);
  });

  it('finishes an in-flight ghost fade when a second update arrives', () => {
    const { instance, fake } = mount(movingSpec());
    const before = new Set(fake.scene().children);
    instance.update(movingSpec({ nodes: NODES.slice(0, 2), edges: [EDGES[0]] }));
    fake.flush();
    expect(fake.scene().children.filter((o) => !before.has(o))).toHaveLength(2);

    const firstGhosts = fake.scene().children.filter((o) => !before.has(o));

    vi.advanceTimersByTime(50);
    instance.update(movingSpec({ nodes: [...NODES.slice(0, 2), EXTRA], edges: [EDGES[0]] }));
    fake.flush();

    // `update()` finishes every in-flight tween, so the first fade is resolved
    // rather than left running against a scene it no longer belongs to.
    for (const ghost of firstGhosts) {
      expect(fake.scene().children).not.toContain(ghost);
    }
  });
});

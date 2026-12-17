/**
 * Camera framing and flights, emphasis, search, selection and the legend.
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

import { FIT_DISTANCE } from '../mount';
import type { Node3D } from '../types';
import {
  callDistance,
  linkObject,
  mount,
  nodeDatum,
  nodeGroup,
  nodeMaterial,
  spec,
  useGraph3DFakes,
} from './graph-3d-mount.test-support';
import { raycasters } from './three-fake';

useGraph3DFakes();

describe('camera', () => {
  it('fits on the first engine tick', () => {
    const { fake } = mount();
    expect(fake.cameraPositionCalls).toHaveLength(0);
    (fake.handlers.onEngineTick as () => void)();
    expect(fake.cameraPositionCalls).toHaveLength(1);
  });

  it('frames the node cloud rather than the library bbox', () => {
    const { fake } = mount();
    // Push the cloud out along one axis: the fit distance has to grow with it.
    for (const node of fake.graph.nodes as unknown as Node3D[]) node.x = (node.x ?? 0) * 4;
    (fake.handlers.onEngineTick as () => void)();
    const first = fake.cameraPositionCalls[0];
    const spread = Math.max(
      ...(fake.graph.nodes as unknown as Node3D[]).map((n) => Math.abs(n.x ?? 0)),
    );
    const distance = Math.hypot(
      first.position.x - (first.lookAt?.x ?? 0),
      first.position.y - (first.lookAt?.y ?? 0),
      first.position.z - (first.lookAt?.z ?? 0),
    );
    // Comfortably outside the cloud, and not the ~2x overshoot the library's
    // own zoomToFit produces.
    expect(distance).toBeGreaterThan(spread);
    expect(distance).toBeLessThan(spread * 6);
  });

  it('stops auto-fitting once the viewer moves the camera', () => {
    const { fake } = mount();
    const canvas = fake.renderer().domElement as unknown as HTMLCanvasElement;
    canvas.dispatchEvent(new Event('pointerdown'));
    (fake.handlers.onEngineTick as () => void)();
    (fake.handlers.onEngineStop as () => void)();
    expect(fake.cameraPositionCalls).toHaveLength(0);
  });

  it('stops auto-fitting once the host moves the camera itself', () => {
    const { instance, fake } = mount();
    instance.zoomToNode('a', { duration: 0 });
    const after = fake.cameraPositionCalls.length;
    (fake.handlers.onEngineTick as () => void)();
    (fake.handlers.onEngineStop as () => void)();
    expect(fake.cameraPositionCalls).toHaveLength(after);
  });

  it('skips the initial fit when fitOnLoad is false', () => {
    const { fake } = mount(spec(), { fitOnLoad: false });
    (fake.handlers.onEngineTick as () => void)();
    (fake.handlers.onEngineStop as () => void)();
    expect(fake.cameraPositionCalls).toHaveLength(0);
  });

  it('re-fits on every engine tick while the layout settles', () => {
    const { fake } = mount();
    const tick = fake.handlers.onEngineTick as () => void;
    // No throttle: a throttled re-fit jumps the camera in visible steps while
    // the cloud expands; a per-tick one glides with it.
    tick();
    tick();
    tick();
    expect(fake.cameraPositionCalls).toHaveLength(3);
    expect(fake.cameraPositionCalls.every((c) => c.ms === 0)).toBe(true);
  });

  it('pulls the load framing in by initialZoom', () => {
    const plain = mount();
    (plain.fake.handlers.onEngineTick as () => void)();
    const zoomed = mount(spec(), { initialZoom: 2 });
    (zoomed.fake.handlers.onEngineTick as () => void)();
    const plainDist = callDistance(plain.fake.cameraPositionCalls[0]);
    const zoomedDist = callDistance(zoomed.fake.cameraPositionCalls[0]);
    expect(zoomedDist).toBeLessThan(plainDist);
    expect(zoomedDist).toBeGreaterThanOrEqual(plainDist / 2 - 1e-6);
  });

  it('frames the whole graph on an explicit zoomToFit despite initialZoom', () => {
    const plain = mount();
    plain.instance.zoomToFit({ duration: 0 });
    const zoomed = mount(spec(), { initialZoom: 2 });
    zoomed.instance.zoomToFit({ duration: 0 });
    expect(callDistance(zoomed.fake.cameraPositionCalls[0])).toBeCloseTo(
      callDistance(plain.fake.cameraPositionCalls[0]),
    );
  });

  it('never zooms the load framing into a cloud stretched towards the camera', () => {
    const { fake } = mount(spec(), { initialZoom: 20 });
    // Deep along z (the default viewing axis), narrow across it: the fit
    // distance is mostly near-side depth, which a naive divide would undercut.
    for (const node of fake.graph.nodes as unknown as Node3D[]) {
      node.z = (node.z ?? 0) * 10 + 500;
    }
    (fake.handlers.onEngineTick as () => void)();
    const call = fake.cameraPositionCalls[0];
    const nodes = fake.graph.nodes as unknown as Node3D[];
    const nearest = Math.max(...nodes.map((n) => n.z ?? 0));
    // The camera looks down -z from the +z side, so it must sit past every node.
    expect(call.position.z).toBeGreaterThan(nearest);
  });

  it('under reduced motion, frames on the first tick and at stop only', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    const { fake } = mount();
    const tick = fake.handlers.onEngineTick as () => void;
    tick();
    tick();
    tick();
    expect(fake.cameraPositionCalls).toHaveLength(1);
    (fake.handlers.onEngineStop as () => void)();
    expect(fake.cameraPositionCalls).toHaveLength(2);
  });

  it('round-trips getCamera through flyTo', () => {
    const { instance, fake } = mount();
    fake.cameraPosition({ x: 30, y: 40, z: 500 }, { x: 5, y: 6, z: 7 }, 0);
    const saved = instance.getCamera();

    fake.cameraPosition({ x: 0, y: 0, z: 1000 }, { x: 0, y: 0, z: 0 }, 0);
    instance.flyTo(saved);

    const restored = instance.getCamera();
    expect(restored.position).toEqual(saved.position);
    expect(restored.target).toEqual(saved.target);
    expect(restored.k).toBeCloseTo(saved.k);
    expect(restored.x).toBeCloseTo(saved.x);
  });

  it('flies to a node with a standoff along its radial direction', () => {
    const { instance, fake } = mount();
    const datum = nodeDatum(fake, 'a');
    datum.x = 0;
    datum.y = 0;
    datum.z = 100;
    instance.zoomToNode('a');
    const call = fake.cameraPositionCalls[fake.cameraPositionCalls.length - 1];
    expect(call.lookAt).toEqual({ x: 0, y: 0, z: 100 });
    expect(call.position.z).toBeGreaterThan(100);
  });

  it('stops auto-fitting once the host calls zoomToFit itself', () => {
    const { instance, fake } = mount();
    instance.zoomToFit({ duration: 0 });
    const after = fake.cameraPositionCalls.length;
    expect(after).toBeGreaterThan(0);
    (fake.handlers.onEngineTick as () => void)();
    (fake.handlers.onEngineStop as () => void)();
    expect(fake.cameraPositionCalls).toHaveLength(after);
  });

  it('reports a full 3D pose through onCameraChange', async () => {
    const onCameraChange = vi.fn();
    const { instance, fake } = mount(spec(), { onCameraChange });
    instance.zoomToNode('a', { duration: 0 });
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));

    expect(onCameraChange).toHaveBeenCalled();
    const cam = onCameraChange.mock.calls[onCameraChange.mock.calls.length - 1][0];
    const call = fake.cameraPositionCalls[fake.cameraPositionCalls.length - 1];
    expect(cam.position).toEqual(call.position);
    expect(cam.target).toEqual(call.lookAt);
    const distance = Math.hypot(
      cam.position.x - cam.target.x,
      cam.position.y - cam.target.y,
      cam.position.z - cam.target.z,
    );
    // 3D has no zoom scalar, so `k` is the reference distance over the current one.
    expect(cam.k).toBeCloseTo(FIT_DISTANCE / distance);
  });

  it('snaps camera flights under reduced motion', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    const { instance, fake } = mount(
      spec({ animation: { camera: { duration: 900 } } } as Partial<GraphSpec>),
    );
    instance.zoomToNode('a');
    expect(fake.cameraPositionCalls[fake.cameraPositionCalls.length - 1].ms).toBe(0);
  });

  it('centerAt keeps the current zoom and recentres', () => {
    const { instance, fake } = mount();
    instance.centerAt(50, 60);
    const call = fake.cameraPositionCalls[fake.cameraPositionCalls.length - 1];
    expect(call.lookAt).toEqual({ x: 50, y: 60, z: 0 });
  });
});

describe('emphasis and hover', () => {
  it('preserves authored ramp colors, alpha and selection when restyling the 3D lines', () => {
    const { fake, instance } = mount(
      spec({ encoding: { edgeColor: { field: 'confidence', type: 'quantitative' } } }),
    );
    instance.selectNode('b', { fly: false });
    const camera = instance.getCamera();
    instance.setTheme({
      theme: {
        colors: {
          defaultSequential: 'ocean',
          sequential: { ocean: ['#eeffff', 'rgba(0, 51, 68, 0.25)'] },
        },
      },
    });
    const paint = () =>
      [0, 1].map((i) => {
        const { color, opacity } = linkObject(fake, i).material;
        return [color.value, opacity];
      });
    // Selection dims edges. Highlighting the neighborhood then restores
    // each stroke to its own authored alpha.
    expect(paint()).toEqual([
      ['#003344', expect.closeTo(0.025)],
      ['#eeffff', expect.closeTo(0.1)],
    ]);
    instance.highlight({ nodeIds: ['b'] });
    expect(paint()).toEqual([
      ['#003344', 0.25],
      ['#eeffff', 1],
    ]);
    expect(instance.getSelectedNodes()).toEqual(['b']);
    expect(instance.getCamera()).toEqual(camera);
    instance.destroy();
  });

  it('dims non-neighbors on hover without rebuilding the scene', () => {
    const { fake } = mount();
    (fake.handlers.onNodeHover as (n: Node3D | null) => void)(nodeDatum(fake, 'a'));

    // 'a' and its neighbor 'b' stay lit (scaled by their compiled opacity);
    // 'c' is outside the neighborhood and dims.
    expect(nodeMaterial(fake, 'a').opacity).toBeCloseTo(nodeDatum(fake, 'a').node.opacity);
    expect(nodeMaterial(fake, 'c').opacity).toBeCloseTo(0.3 * nodeDatum(fake, 'c').node.opacity);
    // refresh() rebuilds every node and link object; hover must never call it.
    expect(fake.refreshCount).toBe(0);
  });

  it('restores on hover-out', () => {
    const { fake } = mount();
    const hover = fake.handlers.onNodeHover as (n: Node3D | null) => void;
    hover(nodeDatum(fake, 'a'));
    hover(null);
    expect(nodeMaterial(fake, 'c').opacity).toBeCloseTo(nodeDatum(fake, 'c').node.opacity);
  });

  it('exempts the seed node from highlight dimming', () => {
    const { instance, fake } = mount(spec({ seedNode: 'c' }));
    instance.highlight({ nodeIds: ['a'] });
    expect(nodeMaterial(fake, 'c').opacity).toBeCloseTo(nodeDatum(fake, 'c').node.opacity);
  });

  it('composes highlight over the standing category filter', () => {
    const { instance } = mount();
    instance.setActiveCategories(['lab']);
    expect(instance.getActiveCategories()).toEqual(['lab']);
    expect(instance.getHighlight()?.sort()).toEqual(['a', 'b']);

    instance.highlight({ nodeIds: ['b', 'c'] });
    // Intersection with the standing filter, not a replacement.
    expect(instance.getHighlight()).toEqual(['b']);

    instance.clearHighlight();
    expect(instance.getHighlight()?.sort()).toEqual(['a', 'b']);
  });

  it('snaps the hover crossfade under reduced motion instead of tweening it', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    // A hover choreography IS configured; reduced motion is what collapses it.
    const { fake } = mount(spec({ animation: { hover: { duration: 400 } } } as Partial<GraphSpec>));
    (fake.handlers.onNodeHover as (n: Node3D | null) => void)(nodeDatum(fake, 'a'));
    // No frame has been pumped, so a tweened value would still be at its start.
    expect(nodeMaterial(fake, 'c').opacity).toBeCloseTo(0.3 * nodeDatum(fake, 'c').node.opacity);
  });

  it('reports highlight changes through onHighlightChange', () => {
    const onHighlightChange = vi.fn();
    const { instance } = mount(spec(), { onHighlightChange });
    instance.highlight({ nodeIds: ['a'] });
    expect(onHighlightChange).toHaveBeenLastCalledWith(['a']);
    instance.clearHighlight();
    expect(onHighlightChange).toHaveBeenLastCalledWith(null);
  });
});

describe('search', () => {
  it('reports matches and dims the rest', () => {
    const { instance, fake } = mount();
    instance.search('alph');
    expect(instance.getSearchMatches()).toEqual(['a']);
    expect(nodeMaterial(fake, 'b').opacity).toBeLessThan(nodeMaterial(fake, 'a').opacity);
    instance.clearSearch();
    expect(instance.getSearchMatches()).toEqual([]);
  });
});

describe('selection and clicks', () => {
  it('fires onNodeClick on every click and tracks selection', () => {
    const onNodeClick = vi.fn();
    const onSelectionChange = vi.fn();
    const { instance, fake } = mount(spec(), { onNodeClick, onSelectionChange });
    const click = fake.handlers.onNodeClick as (n: Node3D, e: MouseEvent) => void;

    click(nodeDatum(fake, 'a'), new MouseEvent('click'));
    click(nodeDatum(fake, 'a'), new MouseEvent('click'));
    expect(onNodeClick).toHaveBeenCalledTimes(2);
    expect(instance.getSelectedNodes()).toEqual(['a']);
    expect(onSelectionChange).toHaveBeenLastCalledWith(['a']);
  });

  it('fires onNodeDoubleClick in addition to the clicks, via a canvas raycast', () => {
    const onNodeDoubleClick = vi.fn();
    const { fake } = mount(spec(), { onNodeDoubleClick });
    const mesh = nodeGroup(fake, 'b').children[0];
    raycasters[raycasters.length - 1].setHits([mesh]);
    fake.canvas.dispatchEvent(new MouseEvent('dblclick'));
    expect(onNodeDoubleClick).toHaveBeenCalledTimes(1);
    expect(onNodeDoubleClick.mock.calls[0][0].id).toBe('b');
  });

  it('selectNode sets the selection and reports it', () => {
    const { instance } = mount();
    instance.selectNode('b');
    expect(instance.getSelectedNodes()).toEqual(['b']);
  });

  it('clears the selection on a background click', () => {
    const onSelectionChange = vi.fn();
    const { instance, fake } = mount(spec(), { onSelectionChange });
    instance.selectNode('b');
    (fake.handlers.onBackgroundClick as () => void)();
    expect(instance.getSelectedNodes()).toEqual([]);
    expect(onSelectionChange).toHaveBeenLastCalledWith([]);
  });
});

describe('legend', () => {
  it('exposes the headless legend and renders the built-in one', () => {
    const { instance, container } = mount();
    const legend = instance.getLegend();
    expect(legend.field).toBe('kind');
    expect(legend.nodes.map((n) => n.label).sort()).toEqual(['dataset', 'lab']);
    expect(container.querySelectorAll('.oc-graph-legend-item').length).toBeGreaterThan(0);
  });

  it('honours legend: false', () => {
    const { container } = mount(spec({ legend: false }));
    expect(container.querySelector('.oc-graph-legend')).toBeNull();
  });

  it('fires onLegendHover with the legend field and value, and null on leave', () => {
    const onLegendHover = vi.fn();
    const { container } = mount(spec(), { onLegendHover });
    const row = container.querySelector('.oc-graph-legend-item') as HTMLButtonElement;
    row.dispatchEvent(new MouseEvent('mouseenter'));
    expect(onLegendHover).toHaveBeenLastCalledWith({
      field: 'kind',
      value: expect.stringMatching(/lab|dataset/),
    });
    row.dispatchEvent(new MouseEvent('mouseleave'));
    expect(onLegendHover).toHaveBeenLastCalledWith(null);
  });

  it('fires onLegendToggle when a legend row is clicked', () => {
    const onLegendToggle = vi.fn();
    const { container } = mount(spec(), { onLegendToggle });
    const row = container.querySelector('.oc-graph-legend-item') as HTMLButtonElement;
    row.click();
    expect(onLegendToggle).toHaveBeenCalledTimes(1);
  });
});

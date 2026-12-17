/**
 * Scene construction, accessors, background, context loss, resize and teardown.
 *
 * Integration tests for the 3D renderer against mocked `three` and `3d-force-graph`. They assert
 * observable outcomes (what an accessor returns for a compiled node, what the handle reports, which
 * material carries which opacity) rather than mock call sequences, so a refactor inside the
 * adapter doesn't rewrite the suite.
 */

import type { GraphSpec } from '@opendata-ai/openchart-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('three', async () => await import('./three-fake'));
vi.mock('three-spritetext', async () => await import('./spritetext-fake'));
vi.mock('3d-force-graph', async () => {
  const mod = await import('./force-graph-fake');
  return { default: mod.FakeForceGraph3D };
});

import type { GraphInstance } from '../../graph-mount';
import type { Link3D, Node3D } from '../types';
import type { FakeForceGraph3D } from './force-graph-fake';
import {
  linkObject,
  mount,
  nodeDatum,
  nodeGroup,
  nodeMaterial,
  spec,
  useGraph3DFakes,
} from './graph-3d-mount.test-support';
import { allocations, raycasters } from './three-fake';

useGraph3DFakes();

// ---------------------------------------------------------------------------

describe('construction', () => {
  it('passes controlType and rendererConfig as constructor options, not setters', () => {
    const { fake } = mount();
    expect(fake.config.controlType).toBe('trackball');
    expect(fake.config.rendererConfig).toEqual({ alpha: true, antialias: true });
    expect(fake.props.controlType).toBeUndefined();
    expect(fake.props.rendererConfig).toBeUndefined();
  });

  it('mounts its surface inside the shared shell wrapper', () => {
    const { container } = mount();
    const wrapper = container.querySelector('.oc-graph-wrapper');
    expect(wrapper?.querySelector('.oc-graph-3d')).not.toBeNull();
  });

  it('disables the nav overlay, node drag and the library tooltip', () => {
    const { fake } = mount();
    expect(fake.props.showNavInfo).toBe(false);
    expect(fake.props.enableNodeDrag).toBe(false);
    expect(fake.props.nodeLabel).toBe('');
    expect(fake.props.linkLabel).toBe('');
  });

  it('sizes the scene clear of the measured attribution footer', () => {
    const { fake, container } = mount();
    expect(fake.props.width).toBe(600);
    const footerHeight = Number(
      container.querySelector('.oc-attribution-footer')?.getAttribute('height') ?? 0,
    );
    expect(fake.props.height + footerHeight).toBe(400);
  });

  it('re-applies the device pixel ratio, clamped like the library does', () => {
    const { instance, fake } = mount();
    const original = globalThis.devicePixelRatio;
    Object.defineProperty(globalThis, 'devicePixelRatio', { value: 3, configurable: true });
    instance.resize();
    expect(fake.renderer().getPixelRatio()).toBe(2);
    Object.defineProperty(globalThis, 'devicePixelRatio', {
      value: original,
      configurable: true,
    });
  });
});

describe('accessor mapping', () => {
  it('maps every compiled node channel', () => {
    const { fake } = mount();
    const datum = nodeDatum(fake, 'a');
    expect((fake.props.nodeVal as (d: Node3D) => number)(datum)).toBe(datum.node.radius);
    expect((fake.props.nodeColor as (d: Node3D) => string)(datum)).toBe(datum.node.fill);
    expect(fake.props.nodeId).toBe('id');
  });

  it('maps every compiled edge channel', () => {
    const { fake } = mount();
    const link = fake.graph.links[0] as unknown as Link3D;
    expect((fake.props.linkColor as (d: Link3D) => string)(link)).toBe(link.edge.stroke);
    expect((fake.props.linkWidth as (d: Link3D) => number)(link)).toBe(link.edge.strokeWidth);
  });

  it('builds a sphere of the compiled radius with its own material', () => {
    const { fake } = mount();
    const datum = nodeDatum(fake, 'a');
    const mesh = nodeGroup(fake, 'a').children[0] as unknown as {
      geometry: { parameters: { radius: number } };
      material: { color: { value: string }; opacity: number; transparent: boolean };
    };
    expect(mesh.geometry.parameters.radius).toBe(datum.node.radius);
    expect(mesh.material.color.value).toBe(datum.node.fill);
    expect(mesh.material.transparent).toBe(true);
    // The compiled nodeOpacity encoding lands on the material, not on the
    // library's global nodeOpacity.
    expect(mesh.material.opacity).toBeCloseTo(datum.node.opacity);
    expect(fake.props.nodeOpacity).toBeUndefined();
  });

  it('gives each node its own material instance', () => {
    const { fake } = mount();
    expect(nodeMaterial(fake, 'a')).not.toBe(nodeMaterial(fake, 'b'));
  });

  it('adds a non-raycasting label sprite carrying the compiled label', () => {
    const { fake } = mount();
    // Sprites are built by the label rank, which needs the node objects to
    // exist: the library's digest is debounced, so the first rank that can see
    // them is the one on the first engine tick.
    (fake.handlers.onEngineTick as () => void)();
    const sprite = nodeGroup(fake, 'a').children[1] as unknown as {
      text: string;
      raycast: () => void;
    };
    expect(sprite.text).toBe('Alpha');
    // A label must never intercept a hover meant for the node behind it.
    expect(sprite.raycast()).toBeUndefined();
  });

  it('renders cylinders below the edge threshold and lines with dashes above style', () => {
    const { fake } = mount();
    // edgeWidth is encoded and there are 2 edges, so cylinders.
    expect(linkObject(fake, 0).type).toBe('Mesh');

    // edgeStyle is an ordinal channel: the first domain value takes 'solid',
    // the second 'dashed'.
    const dashed = mount(
      spec({ encoding: { edgeStyle: { field: 'confidence', type: 'nominal' } } }),
    );
    const materials = [0, 1].map((i) => {
      const obj = linkObject(dashed.fake, i);
      expect(obj.type).toBe('Line');
      return (obj.material as unknown as { type: string }).type;
    });
    expect(materials).toContain('LineDashedMaterial');
    expect(materials).toContain('LineBasicMaterial');
  });
});

describe('background', () => {
  it('clears to fully transparent for a transparent theme', () => {
    const { fake, container } = mount(
      spec({
        theme: { colors: { background: 'transparent', text: '#111' } },
      } as Partial<GraphSpec>),
    );
    expect(fake.props.backgroundColor).toBe('rgba(0,0,0,0)');
    const wrapper = container.querySelector('.oc-graph-wrapper') as HTMLElement;
    expect(wrapper.style.background).toBe('transparent');
  });

  it('clears to the resolved surface when the spec did not ask for transparency', () => {
    const { fake } = mount();
    expect(fake.props.backgroundColor).not.toBe('rgba(0,0,0,0)');
    expect(typeof fake.props.backgroundColor).toBe('string');
  });
});

describe('webgl context loss', () => {
  it('preventDefaults the loss so the browser will restore the context', () => {
    const { fake } = mount();
    const event = new Event('webglcontextlost', { cancelable: true });
    fake.canvas.dispatchEvent(event);
    // Without preventDefault the context is gone for good and the canvas
    // stays blank.
    expect(event.defaultPrevented).toBe(true);
  });

  it('leaves the restore to three, without a refresh', () => {
    const { fake } = mount();
    fake.canvas.dispatchEvent(new Event('webglcontextrestored'));
    // three's own `onContextRestore` reallocates the GL resources for every
    // object already in the scene. `refresh()` would tear the scene down and
    // re-add it, and resume the engine for a spurious tick.
    expect(fake.refreshCount).toBe(0);
  });
});

describe('resize', () => {
  it('pushes the shell size onto the scene', () => {
    const { instance, fake, container } = mount();
    fake.props.width = 0;
    instance.resize();
    expect(fake.props.width).toBe(600);
    const footerHeight = Number(
      container.querySelector('.oc-attribution-footer')?.getAttribute('height') ?? 0,
    );
    expect(fake.props.height + footerHeight).toBe(400);
  });
});

describe('destroy', () => {
  let instance: GraphInstance;
  let fake: FakeForceGraph3D;
  let container: HTMLElement;

  beforeEach(() => {
    ({ instance, fake, container } = mount());
  });

  it('disposes every geometry, material and sprite texture it created', () => {
    expect(allocations.created.size).toBeGreaterThan(0);
    instance.destroy();
    const leaked = [...allocations.created].filter((o) => !allocations.disposed.has(o));
    expect(leaked).toEqual([]);
  });

  it('forces the WebGL context loss and runs the library destructor', () => {
    instance.destroy();
    expect(fake.destructorCount).toBe(1);
    expect(fake.fakeRenderer.disposeCount).toBe(1);
    expect(fake.fakeRenderer.contextLossCount).toBe(1);
  });

  it('removes the wrapper from the container', () => {
    instance.destroy();
    expect(container.querySelector('.oc-graph-wrapper')).toBeNull();
  });

  it('is idempotent', () => {
    instance.destroy();
    instance.destroy();
    expect(fake.destructorCount).toBe(1);
  });

  it('leaves no dblclick listener behind', () => {
    const onNodeDoubleClick = vi.fn();
    const local = mount(spec(), { onNodeDoubleClick });
    const mesh = nodeGroup(local.fake, 'b').children[0];
    raycasters[raycasters.length - 1].setHits([mesh]);
    local.instance.destroy();
    local.fake.canvas.dispatchEvent(new MouseEvent('dblclick'));
    expect(onNodeDoubleClick).not.toHaveBeenCalled();
  });
});

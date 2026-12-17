/**
 * Both graph renderers take publisher CSS, explicit theme options and dark mode as one committed
 * appearance and repaint in place: the simulation, camera, a running flight, selection, search,
 * highlight and a waiting entrance all survive a restyle, and a rejected action commits nothing.
 * Publisher values are inline on the mount, because happy-dom resolves custom properties only
 * from an element's own declarations.
 */
import type { DesignDiagnostic, GraphSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('three', async () => await import('../graph-3d/__tests__/three-fake'));
vi.mock('three-spritetext', async () => await import('../graph-3d/__tests__/spritetext-fake'));
vi.mock('3d-force-graph', async () => {
  const mod = await import('../graph-3d/__tests__/force-graph-fake');
  return { default: mod.FakeForceGraph3D };
});

import { createFakeObserver, stubPageLayout } from '../__test-fixtures__/visibility';
import { GraphCanvasRenderer } from '../graph/canvas-renderer';
import type { GraphRenderState } from '../graph/types';
import { createGraph3D } from '../graph-3d';
import {
  type FakeForceGraph3D,
  forceGraphInstances,
  resetForceGraphFakes,
} from '../graph-3d/__tests__/force-graph-fake';
import type { Group } from '../graph-3d/__tests__/three-fake';
import type { Node3D } from '../graph-3d/types';
import { createGraph, type GraphInstance, type GraphMountOptions } from '../graph-mount';
import { setObserverFactory } from '../visibility';

const network: GraphSpec = {
  type: 'graph',
  chrome: { title: 'Who cites whom' },
  nodes: [
    { id: 'a', kind: 'lab' },
    { id: 'b', kind: 'lab' },
    { id: 'c', kind: 'dataset' },
  ],
  edges: [
    { source: 'a', target: 'b' },
    { source: 'b', target: 'c' },
  ],
  encoding: {
    nodeColor: { field: 'kind', type: 'nominal' },
    nodeLabel: { field: 'id' },
  },
  animation: false,
};
const brand = { colors: { categorical: ['#aa0000', '#00aa00'], text: '#123456' } };
const DIMENSION_WARNING = 'createGraph: update() cannot change dimensions; remount the graph';

function host(): HTMLElement {
  const el = document.createElement('div');
  el.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
  el.style.setProperty('--oc-title-size', '30px');
  document.body.append(el);
  return el;
}

const wrapper = (el: HTMLElement) => el.querySelector<HTMLElement>('.oc-graph-wrapper')!;
const titleSize = (el: HTMLElement) => wrapper(el).style.getPropertyValue('--_oc-title-size');
const titleText = (el: HTMLElement) => el.querySelector('.oc-title')?.textContent;

/**
 * Resolves once every MutationObserver in the element's window has received the records written
 * so far. A checkpoint observer writes after the test's writes, and the window delivers
 * observers' records in the order they were queued.
 */
function mutationsDelivered(el: HTMLElement): Promise<void> {
  const doc = el.ownerDocument;
  const marker = doc.createElement('span');
  return new Promise((resolve) => {
    const checkpoint = new doc.defaultView!.MutationObserver(() => {
      checkpoint.disconnect();
      resolve();
    });
    checkpoint.observe(marker, { attributes: true });
    marker.setAttribute('data-checkpoint', '');
  });
}

/** Every graph a case mounts, destroyed after the case even when it fails part way. */
const graphs: GraphInstance[] = [];
function mountGraph(...args: Parameters<typeof createGraph>): GraphInstance {
  const graph = createGraph(...args);
  graphs.push(graph);
  return graph;
}

/** A document whose `PendingFace` webfont is still loading until `finish()`. */
function pendingFonts() {
  let resolve = () => {};
  const ready = new Promise<void>((done) => {
    resolve = done;
  });
  const check = (font: string) => !font.includes('PendingFace');
  Object.defineProperty(document, 'fonts', { configurable: true, value: { check, ready } });
  return {
    async finish() {
      resolve();
      await ready;
      await Promise.resolve();
    },
  };
}
const fontsDescriptor = Object.getOwnPropertyDescriptor(document, 'fonts');

afterEach(() => {
  for (const graph of graphs.splice(0)) graph.destroy();
  if (fontsDescriptor) Object.defineProperty(document, 'fonts', fontsDescriptor);
  else Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
  document.body.replaceChildren();
  setObserverFactory(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('2D canvas graph', () => {
  let frames: Map<number, FrameRequestCallback>;
  let nextFrame: number;
  let now: number;
  let painted: GraphRenderState[];

  function pump(ts: number): void {
    now = ts;
    const due = [...frames.values()];
    frames.clear();
    for (const callback of due) callback(ts);
  }

  /** Let the deferred sync warmup start, then run frames until the simulation stops. */
  async function settle(span = 3000): Promise<void> {
    await Promise.resolve();
    const end = now + span;
    for (let t = now; t <= end; t += 25) pump(t);
  }

  const last = () => painted[painted.length - 1]!;
  const positions = (state: GraphRenderState) => state.nodes.map((n) => [n.id, n.x, n.y]);
  const fills = (state: GraphRenderState) => state.nodes.map((n) => [n.id, n.fill]);

  beforeEach(() => {
    frames = new Map();
    nextFrame = 1;
    now = 0;
    painted = [];
    const context = new Proxy(
      {},
      { get: (_t, member) => (member === 'measureText' ? () => ({ width: 0 }) : () => {}) },
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => context as CanvasRenderingContext2D,
    );
    const request = (callback: FrameRequestCallback) => {
      frames.set(nextFrame, callback);
      return nextFrame++;
    };
    const cancel = (id: number) => frames.delete(id);
    vi.stubGlobal('requestAnimationFrame', request);
    vi.stubGlobal('cancelAnimationFrame', cancel);
    // The host subscription schedules on the owning window.
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(request);
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(cancel);
    vi.stubGlobal('performance', { now: () => now });
    vi.spyOn(GraphCanvasRenderer.prototype, 'render').mockImplementation((state) => {
      painted.push(state);
    });
  });

  it('restyles in place, keeping positions, camera, selection, search and highlight', async () => {
    const el = host();
    const graph = mountGraph(el, network, { autoResize: false });
    await settle();
    graph.selectNode('a', { fly: false });
    graph.search('b');
    graph.highlight({ nodeIds: ['c'] });
    graph.flyTo({ x: 10, y: 5, k: 1.5 }, { duration: 0 });
    pump(now + 25);
    const before = last();
    const camera = graph.getCamera();

    graph.setTheme({ theme: brand, darkMode: 'force' });
    await settle(500);

    expect(last().theme.isDark).toBe(true);
    // Categories take palette slots in sorted order: dataset, then lab.
    expect(fills(last())).toEqual([
      ['a', '#00aa00'],
      ['b', '#00aa00'],
      ['c', '#aa0000'],
    ]);
    expect(positions(last())).toEqual(positions(before));
    expect(graph.getCamera()).toEqual(camera);
    expect(graph.getSelectedNodes()).toEqual(['a']);
    expect(graph.getSearchMatches()).toEqual(['b']);
    expect(graph.getHighlight()).toEqual(['c']);
    expect(wrapper(el).classList.contains('oc-dark')).toBe(true);
    expect(el.classList.contains('oc-dark')).toBe(true);
    expect(wrapper(el).style.getPropertyValue('--_oc-text')).toBe('#123456');
    graph.destroy();
  });

  it('keeps a running camera flight going through a restyle', async () => {
    const el = host();
    const graph = mountGraph(
      el,
      { ...network, animation: { enter: false } },
      { autoResize: false },
    );
    await settle();
    graph.flyTo({ x: 40, y: 20, k: 2 }, { duration: 1000 });
    // A tween starts its clock on the first frame after it is added.
    pump(now + 16);
    pump(now + 300);
    const midFlight = graph.getCamera();
    expect(midFlight.k).toBeGreaterThan(1);
    expect(midFlight.k).toBeLessThan(2);

    graph.setTheme({ darkMode: 'force' });
    expect(graph.getCamera()).toEqual(midFlight);
    await settle(1500);
    expect(graph.getCamera().k).toBeCloseTo(2);
    graph.destroy();
  });

  it('holds a waiting entrance through a restyle and plays it once seen', async () => {
    const observer = createFakeObserver();
    setObserverFactory(observer.factory);
    stubPageLayout();
    const el = host();
    const graph = mountGraph(
      el,
      { ...network, animation: { enter: { duration: 400 } } },
      { autoResize: false },
    );
    await settle();
    expect(last().entrance?.t).toBe(0);

    graph.setTheme({ darkMode: 'force' });
    await settle(500);
    expect(last().entrance?.t).toBe(0);
    expect(graph.entrancePlayed).toBe(false);

    observer.fire(el, 1, 600);
    await settle(1000);
    expect(graph.entrancePlayed).toBe(true);
    expect(last().entrance).toBeUndefined();
    expect(last().theme.isDark).toBe(true);
    graph.destroy();
  });

  it('keeps the previous view when a combined update is rejected, then accepts the retry', async () => {
    const el = host();
    const graph = mountGraph(el, network, { autoResize: false });
    await settle();
    const appearance = { theme: brand, darkMode: 'force' as const };

    expect(() => graph.update({ ...network, locale: 5 } as never, { appearance })).toThrow(
      /\/locale/,
    );
    graph.resize();
    pump(now + 25);
    expect(last().theme.isDark).toBe(false);
    expect(wrapper(el).classList.contains('oc-dark')).toBe(false);
    expect(titleText(el)).toBe('Who cites whom');
    // A later publisher change restyles the accepted spec, not the rejected draft.
    el.style.setProperty('--oc-title-size', '26px');
    graph.refreshTheme();
    expect(titleSize(el)).toBe('26px');
    expect(wrapper(el).classList.contains('oc-dark')).toBe(false);

    graph.update({ ...network, chrome: { title: 'Retry' } }, { appearance });
    pump(now + 25);
    expect(last().theme.isDark).toBe(true);
    expect(titleText(el)).toBe('Retry');
    expect(wrapper(el).style.getPropertyValue('--_oc-text')).toBe('#123456');
    graph.destroy();
  });

  it('treats a malformed appearance as no change and an empty one as a clear', () => {
    const el = host();
    const graph = mountGraph(el, network, { autoResize: false });
    graph.setTheme({ darkMode: 'force' });
    graph.setTheme('dark' as never);
    graph.update(network, { appearance: 7 as never });
    graph.update(network, null as never);
    expect(wrapper(el).classList.contains('oc-dark')).toBe(true);

    graph.update(network, { appearance: {} });
    expect(wrapper(el).classList.contains('oc-dark')).toBe(false);
    graph.destroy();
  });

  it('follows the publisher until an explicit option wins, and again once it is cleared', () => {
    const el = host();
    const graph = mountGraph(el, network, { autoResize: false });
    expect(titleSize(el)).toBe('30px');
    el.style.setProperty('--oc-title-size', '26px');
    graph.resize();
    expect(titleSize(el)).toBe('26px');

    graph.setTheme({ theme: { chrome: { title: { fontSize: 36 } } } });
    el.style.setProperty('--oc-title-size', '22px');
    graph.refreshTheme();
    expect(titleSize(el)).toBe('36px');
    graph.setTheme({});
    expect(titleSize(el)).toBe('22px');
    graph.destroy();
    expect(el.style.getPropertyValue('--oc-title-size')).toBe('22px');
  });

  it('leaves the chrome alone when an explicit refresh finds nothing new', () => {
    const el = host();
    const graph = mountGraph(el, network, { autoResize: false });
    const title = el.querySelector('.oc-title');
    graph.refreshTheme();
    expect(el.querySelector('.oc-title')).toBe(title);
    graph.destroy();
  });

  it('follows a publisher change automatically and stops after destroy', async () => {
    const el = host();
    const diagnostics: DesignDiagnostic[] = [];
    const graph = mountGraph(el, network, {
      autoResize: false,
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    });
    // A live graph in the same document shows when the next delivery has rendered.
    const control = host();
    const controlDiagnostics: DesignDiagnostic[] = [];
    mountGraph(control, network, {
      autoResize: false,
      onDiagnostic: (diagnostic) => controlDiagnostics.push(diagnostic),
    });
    el.style.setProperty('--oc-title-size', '24px');
    await mutationsDelivered(el);
    pump(now + 16);
    expect(titleSize(el)).toBe('24px');

    graph.destroy();
    el.style.setProperty('--oc-title-weight', 'heavy');
    control.style.setProperty('--oc-title-weight', 'heavy');
    control.style.setProperty('--oc-title-size', '20px');
    await mutationsDelivered(control);
    pump(now + 16);
    expect(titleSize(control)).toBe('20px');
    expect(controlDiagnostics.map((d) => d.path)).toEqual(['/hostTheme/--oc-title-weight']);
    expect(diagnostics).toEqual([]);
    expect(el.innerHTML).toBe('');
    expect(el.classList.contains('oc-dark')).toBe(false);
  });

  it('reflows once a pending chrome webfont loads, reading the publisher again', async () => {
    const fonts = pendingFonts();
    const el = host();
    const graph = mountGraph(
      el,
      { ...network, theme: { fonts: { family: 'PendingFace' } } },
      { autoResize: false },
    );
    expect(el.dataset.ocFontsState).toBe('pending');
    el.style.setProperty('--oc-title-size', '27px');
    await fonts.finish();
    expect(el.dataset.ocFontsState).toBe('ready');
    expect(titleSize(el)).toBe('27px');
    graph.destroy();
  });

  it('reports a malformed publisher value once, after the graph is accepted', () => {
    const el = host();
    el.style.setProperty('--oc-title-weight', 'heavy');
    const diagnostics: DesignDiagnostic[] = [];
    const onWarn = vi.fn();
    const graph = mountGraph(el, network, {
      autoResize: false,
      onWarn,
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    });
    graph.refreshTheme();
    graph.setTheme({ darkMode: 'force' });
    expect(() => graph.update({ ...network, locale: 5 } as never)).toThrow(/\/locale/);
    expect(diagnostics).toEqual([
      {
        code: 'theme.invalid-override',
        severity: 'warning',
        origin: 'author',
        status: 'failed',
        path: '/hostTheme/--oc-title-weight',
        message: '--oc-title-weight "heavy" is not a font weight.',
        viewport: { width: 800, height: 600 },
      },
    ]);
    expect(onWarn).not.toHaveBeenCalled();
    graph.destroy();
  });

  it('warns and commits nothing when an update would change dimensions', () => {
    const el = host();
    const onWarn = vi.fn();
    const diagnostics: DesignDiagnostic[] = [];
    const graph = mountGraph(el, network, {
      autoResize: false,
      onWarn,
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    });
    // An option the compiler falls back from is reported only with an accepted render.
    const appearance = {
      darkMode: 'force' as const,
      theme: { fonts: { sizes: { title: 'big' } } },
    };
    graph.update({ ...network, dimensions: 3 }, { appearance } as never);
    expect(onWarn.mock.calls).toEqual([[DIMENSION_WARNING]]);
    expect(diagnostics).toEqual([]);
    expect(wrapper(el).classList.contains('oc-dark')).toBe(false);

    graph.update(network, { appearance } as never);
    expect(wrapper(el).classList.contains('oc-dark')).toBe(true);
    expect(diagnostics.map(({ code, path }) => [code, path])).toEqual([
      ['theme.invalid-override', '/options/theme/fonts/sizes/title'],
    ]);
    graph.destroy();
  });

  it('reports a malformed root through the compiler on create and update', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => mountGraph(host(), null as never)).toThrow(/non-null object/);
    const el = host();
    const graph = mountGraph(el, network, { autoResize: false });
    expect(() => graph.update(5 as never, { appearance: { darkMode: 'force' } })).toThrow(
      /non-null object/,
    );
    expect(wrapper(el).classList.contains('oc-dark')).toBe(false);
    expect(titleText(el)).toBe('Who cites whom');
    graph.destroy();
  });
});

describe('3D WebGL graph', () => {
  const spatial: GraphSpec = { ...network, dimensions: 3 };

  function mount(spec: GraphSpec = spatial, options?: GraphMountOptions) {
    const el = host();
    const graph = createGraph3D(el, spec, { autoResize: false, ...options });
    graphs.push(graph);
    const fake = forceGraphInstances[forceGraphInstances.length - 1]!;
    fake.flush();
    return { el, graph, fake };
  }

  function node(fake: FakeForceGraph3D, id: string) {
    const datum = fake.graph.nodes.find((n) => (n as unknown as Node3D).id === id)!;
    const group = (fake.props.nodeThreeObject as (d: Node3D) => Group)(datum as unknown as Node3D);
    const [mesh, sprite] = group.children as unknown as [
      { material: { opacity: number; color: { value: string } } },
      { color: string } | undefined,
    ];
    return { datum: datum as unknown as Node3D, material: mesh.material, sprite };
  }

  const place = (d: Node3D) => [d.x, d.y, d.z];

  beforeEach(() => {
    resetForceGraphFakes();
  });

  it('repaints background, materials and labels without reheating the layout or moving the camera', () => {
    const { el, graph, fake } = mount();
    fake.handlers.onEngineStop?.();
    const before = place(node(fake, 'a').datum);
    const layouts = fake.graphDataCalls;
    const cameraMoves = fake.cameraPositionCalls.length;
    const lightSurface = fake.props.backgroundColor;

    graph.setTheme({ theme: brand, darkMode: 'force' });

    const a = node(fake, 'a');
    expect(a.material.color.value).toBe('#00aa00');
    expect(node(fake, 'c').material.color.value).toBe('#aa0000');
    expect(a.sprite?.color).toBe('#123456');
    expect(fake.props.backgroundColor).not.toBe(lightSurface);
    expect(wrapper(el).classList.contains('oc-dark')).toBe(true);
    expect(place(a.datum)).toEqual(before);
    expect(fake.graphDataCalls).toBe(layouts);
    expect(fake.cameraPositionCalls).toHaveLength(cameraMoves);
    graph.destroy();
  });

  it('splits translucent paint into color and opacity and restores the settled opacity', () => {
    const translucent = { colors: { categorical: ['#00aa00', 'rgba(170, 0, 0, 0.5)'] } };
    const { graph, fake } = mount(spatial, { theme: translucent });
    expect(node(fake, 'a').material).toMatchObject({ opacity: 0.5, color: { value: '#aa0000' } });
    graph.highlight({ nodeIds: ['c'] });
    const dimmed = node(fake, 'a').material.opacity;
    expect(dimmed).toBeGreaterThan(0);
    expect(dimmed).toBeLessThan(0.5);

    for (const darkMode of ['force', 'off', 'force', 'off'] as const)
      graph.setTheme({ theme: translucent, darkMode });

    expect(node(fake, 'a').material).toMatchObject({
      opacity: dimmed,
      color: { value: '#aa0000' },
    });
    graph.clearHighlight();
    expect(node(fake, 'a').material.opacity).toBe(0.5);
    expect(graph.getHighlight()).toBeNull();
    graph.destroy();
  });

  it('keeps a waiting entrance hidden through a restyle and plays it once seen', () => {
    const observer = createFakeObserver();
    setObserverFactory(observer.factory);
    stubPageLayout();
    vi.useFakeTimers({ toFake: ['setTimeout', 'performance', 'requestAnimationFrame'] });
    try {
      const { el, graph, fake } = mount({ ...spatial, animation: { enter: { duration: 400 } } });
      graph.setTheme({ theme: brand });
      expect(node(fake, 'a').material.opacity).toBe(0);
      expect(graph.entrancePlayed).toBe(false);

      observer.fire(el, 1, 600);
      vi.advanceTimersByTime(2000);
      expect(graph.entrancePlayed).toBe(true);
      expect(node(fake, 'a').material).toMatchObject({ opacity: 1, color: { value: '#00aa00' } });
      graph.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the previous view when a combined update is rejected, then accepts the retry', () => {
    const { el, graph, fake } = mount();
    const surface = fake.props.backgroundColor;
    const appearance = { theme: brand, darkMode: 'force' as const };

    expect(() => graph.update({ ...spatial, locale: 5 } as never, { appearance })).toThrow(
      /\/locale/,
    );
    expect(fake.props.backgroundColor).toBe(surface);
    expect(node(fake, 'a').material.color.value).not.toBe('#00aa00');

    graph.update({ ...network, chrome: { title: 'Retry' } }, { appearance });
    expect(node(fake, 'a').material.color.value).toBe('#00aa00');
    expect(fake.props.backgroundColor).not.toBe(surface);
    expect(titleText(el)).toBe('Retry');
    graph.destroy();
  });

  it('follows the publisher title through refresh, and an explicit option over it', () => {
    const { el, graph } = mount();
    expect(titleSize(el)).toBe('30px');
    el.style.setProperty('--oc-title-size', '24px');
    graph.refreshTheme();
    expect(titleSize(el)).toBe('24px');
    graph.update(spatial, { appearance: { theme: { chrome: { title: { fontSize: 40 } } } } });
    expect(titleSize(el)).toBe('40px');
    graph.destroy();
  });

  it('reflows once a pending chrome webfont loads', async () => {
    const fonts = pendingFonts();
    const { el, graph } = mount({ ...spatial, theme: { fonts: { family: 'PendingFace' } } });
    expect(el.dataset.ocFontsState).toBe('pending');
    el.style.setProperty('--oc-title-size', '27px');
    await fonts.finish();
    expect(el.dataset.ocFontsState).toBe('ready');
    expect(titleSize(el)).toBe('27px');
    graph.destroy();
  });

  it('warns and commits nothing when an update would leave three dimensions', () => {
    const onWarn = vi.fn();
    const { el, graph } = mount(spatial, { onWarn });
    graph.update({ ...network, dimensions: 2 }, { appearance: { darkMode: 'force' } });
    expect(onWarn).toHaveBeenCalledWith(DIMENSION_WARNING);
    expect(wrapper(el).classList.contains('oc-dark')).toBe(false);
    graph.destroy();
  });
});

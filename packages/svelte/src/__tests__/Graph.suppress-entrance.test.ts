/**
 * Svelte Graph wrapper: a theme change restyles the live graph and keeps its entrance
 * state, and a structural recreation suppresses the entrance only when the previous
 * instance's entrance played.
 *
 * Renders the real vanilla graph. Whether the entrance played is read off the
 * public camera (see `playsEntrance`); rAF and performance.now run on a manual
 * frame clock.
 */

import type { GraphSpec } from '@opendata-ai/openchart-core';
import { cleanup, render, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type FrameClock,
  installFrameClock,
  playsEntrance,
  playsEntranceOnSeen,
} from '../../../vanilla/src/__test-fixtures__/graph-frame-clock';
import { createFakeObserver } from '../../../vanilla/src/__test-fixtures__/visibility';
import { setObserverFactory } from '../../../vanilla/src/visibility';
import Graph from '../Graph.svelte';

// Warmed so the first delivered tick is near-settled and starts the entrance.
// The setup's global getBoundingClientRect stub gives happy-dom a layout, so a
// 'visible' entrance would wait on an IntersectionObserver that never fires.
const spec: GraphSpec = {
  type: 'graph',
  nodes: [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
    { id: 'c', label: 'C' },
  ],
  edges: [
    { source: 'a', target: 'b' },
    { source: 'b', target: 'c' },
  ],
  layout: { type: 'force', warmup: 30 },
  animation: { enter: { trigger: 'mount' } },
};

type Api = {
  update(spec: GraphSpec): void;
  search(text: string): void;
  getSearchMatches(): string[];
  getCamera: () => { k: number };
};

let clock: FrameClock;

beforeEach(() => {
  clock = installFrameClock();
});

afterEach(() => {
  cleanup();
  clock.restore();
  setObserverFactory(null);
});

async function renderGraph(props: Record<string, unknown>) {
  const result = render(Graph, { props });
  await waitFor(() => expect(result.container.querySelector('canvas')).not.toBeNull());
  return result;
}

/** A structural prop change recreates the graph; theme changes restyle it in place. */
async function recreate(result: Awaited<ReturnType<typeof renderGraph>>): Promise<void> {
  const before = result.container.querySelector('canvas');
  await result.rerender({ legend: false });
  await waitFor(() => {
    const now = result.container.querySelector('canvas');
    expect(now).not.toBeNull();
    expect(now).not.toBe(before);
  });
}

const wrapperOf = (container: Element) => container.querySelector('.oc-graph-wrapper');

describe('Graph suppressEntrance', () => {
  it('a theme change restyles the same graph without replaying the entrance', async () => {
    const result = await renderGraph({ spec, darkMode: 'off' });
    const api = result.component as unknown as Api;
    expect(await playsEntrance(clock, () => api.getCamera().k)).toBe(true);
    const first = wrapperOf(result.container);
    expect(first?.classList.contains('oc-dark')).toBe(false);

    await result.rerender({ darkMode: 'force' });
    expect(wrapperOf(result.container)).toBe(first);
    expect(first?.classList.contains('oc-dark')).toBe(true);
    expect(await playsEntrance(clock, () => api.getCamera().k, 2000)).toBe(false);
  });

  it('a theme change while the entrance still waits to be seen keeps it armed', async () => {
    // Default trigger ('visible'), held by a fake observer the test drives.
    const observer = createFakeObserver();
    setObserverFactory(observer.factory);
    const result = await renderGraph({ spec: { ...spec, animation: undefined }, darkMode: 'off' });
    const api = result.component as unknown as Api;
    await Promise.resolve();
    clock.pump(0);
    expect(observer.observed.size).toBe(1);
    const first = wrapperOf(result.container);

    await result.rerender({ darkMode: 'force' });
    expect(wrapperOf(result.container)).toBe(first);
    expect(first?.classList.contains('oc-dark')).toBe(true);
    expect(await playsEntranceOnSeen(clock, observer, () => api.getCamera().k, 100)).toBe(true);
  });

  it('a recreation after the entrance played does not replay it', async () => {
    const result = await renderGraph({ spec, darkMode: 'off' });
    const api = result.component as unknown as Api;
    expect(await playsEntrance(clock, () => api.getCamera().k)).toBe(true);

    await recreate(result);
    expect(await playsEntrance(clock, () => api.getCamera().k, 2000)).toBe(false);
  });

  it('a recreation while the entrance still waits to be seen replays it on the new graph', async () => {
    // Default trigger ('visible'), held by a fake observer the test drives.
    const observer = createFakeObserver();
    setObserverFactory(observer.factory);
    const result = await renderGraph({ spec: { ...spec, animation: undefined }, darkMode: 'off' });
    const api = result.component as unknown as Api;
    await Promise.resolve();
    clock.pump(0);
    // Armed and unseen.
    expect(observer.observed.size).toBe(1);

    await recreate(result);
    expect(await playsEntranceOnSeen(clock, observer, () => api.getCamera().k, 100)).toBe(true);
  });
});

it('retains the graph supplied through update across recreation until the prop changes', async () => {
  const result = await renderGraph({ spec });
  const api = result.component as unknown as Api;
  const graph = (label: string): GraphSpec => ({
    ...spec,
    nodes: spec.nodes.map((node) => (node.id === 'a' ? { ...node, label } : node)),
    encoding: { nodeLabel: { field: 'label' } },
  });
  const finds = (label: string) => {
    api.search(label);
    return api.getSearchMatches();
  };
  api.update(graph('Newspaper'));
  expect(finds('Newspaper')).toEqual(['a']);
  await result.rerender({ spec: { ...spec }, legend: false });
  expect(finds('Newspaper')).toEqual(['a']);
  await result.rerender({ spec: graph('Magazine') });
  expect(finds('Magazine')).toEqual(['a']);
  expect(finds('Newspaper')).toEqual([]);
});

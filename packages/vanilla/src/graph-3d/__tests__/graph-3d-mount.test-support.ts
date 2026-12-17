/**
 * Shared fixtures for the 3D renderer suites, which run against the fake `three`, `three-spritetext`
 * and `3d-force-graph` modules. Each suite declares those `vi.mock` calls itself, because Vitest
 * hoists them per test file, and calls `useGraph3DFakes()` at file scope.
 */

import type { GraphSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, vi } from 'vitest';
import { createGraph3D } from '../index';
import type { Link3D, Node3D } from '../types';
import {
  type FakeForceGraph3D,
  forceGraphInstances,
  resetForceGraphFakes,
} from './force-graph-fake';
import { type Group, type Line, raycasters, resetAllocations } from './three-fake';

export const NODES = [
  { id: 'a', label: 'Alpha', kind: 'lab', weight: 1, rel: 1 },
  { id: 'b', label: 'Beta', kind: 'lab', weight: 0.6, rel: 0.5 },
  { id: 'c', label: 'Gamma', kind: 'dataset', weight: 0.2, rel: 0.2 },
];
export const EDGES = [
  { source: 'a', target: 'b', confidence: 0.9 },
  { source: 'b', target: 'c', confidence: 0.2 },
];

export function spec(overrides: Partial<GraphSpec> = {}): GraphSpec {
  return {
    type: 'graph',
    dimensions: 3,
    nodes: NODES,
    edges: EDGES,
    encoding: {
      nodeColor: { field: 'kind', type: 'nominal' },
      nodeSize: { field: 'weight', type: 'quantitative' },
      nodeOpacity: { field: 'rel', type: 'quantitative' },
      nodeLabel: { field: 'label' },
      edgeWidth: { field: 'confidence', type: 'quantitative' },
    },
    // Hover choreography off by default so emphasis snaps and assertions on
    // material.opacity don't have to wait for a tween.
    animation: false,
    ...overrides,
  } as GraphSpec;
}

export function mount(
  s: GraphSpec = spec(),
  options?: Parameters<typeof createGraph3D>[2],
  flush = true,
) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const instance = createGraph3D(container, s, options);
  const fake = forceGraphInstances[forceGraphInstances.length - 1];
  // The library's digest is debounced; every test but the deferred-creation
  // one wants the steady state where the objects exist.
  if (flush) fake.flush();
  return { container, instance, fake };
}

export function nodeDatum(fake: FakeForceGraph3D, id: string): Node3D {
  return fake.graph.nodes.find((n) => (n as unknown as Node3D).id === id) as unknown as Node3D;
}

export function nodeGroup(fake: FakeForceGraph3D, id: string): Group {
  const accessor = fake.props.nodeThreeObject as (d: Node3D) => Group;
  return accessor(nodeDatum(fake, id));
}

export function nodeMaterial(fake: FakeForceGraph3D, id: string) {
  return (nodeGroup(fake, id).children[0] as unknown as { material: { opacity: number } }).material;
}

export function linkObject(fake: FakeForceGraph3D, index: number) {
  const accessor = fake.props.linkThreeObject as (d: Link3D) => Line;
  return accessor(fake.graph.links[index] as unknown as Link3D);
}

export function callDistance(call: FakeForceGraph3D['cameraPositionCalls'][number]): number {
  return Math.hypot(
    call.position.x - (call.lookAt?.x ?? 0),
    call.position.y - (call.lookAt?.y ?? 0),
    call.position.z - (call.lookAt?.z ?? 0),
  );
}

/**
 * Resets the fakes and the document before each test, and restores spies (matchMedia, for the
 * reduced-motion cases) after it, so an assertion that throws mid-test cannot leak one.
 */
export function useGraph3DFakes() {
  beforeEach(() => {
    resetForceGraphFakes();
    resetAllocations();
    raycasters.length = 0;
    document.body.replaceChildren();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });
}

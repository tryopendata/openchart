/**
 * Shared fixtures for the graph canvas renderer suites: recording canvas contexts that capture draw
 * calls (and, for the tracking variant, interleaved style assignments), plus node, edge, theme,
 * render-state and focus-snapshot builders.
 */

import type { ResolvedTheme } from '@opendata-ai/openchart-core';
import type { FocusSnapshot } from '../focus-transition';
import type { GraphRenderState, PositionedEdge, PositionedNode } from '../types';

// ---------------------------------------------------------------------------
// Recording canvas context proxy
// ---------------------------------------------------------------------------

export interface DrawCall {
  method: string;
  args: unknown[];
  /** globalAlpha in effect at fill/stroke time. */
  alpha?: number;
}

export function createRecordingCanvas(): {
  canvas: HTMLCanvasElement;
  calls: DrawCall[];
} {
  const calls: DrawCall[] = [];

  // Methods we want to track
  const trackedMethods = [
    'clearRect',
    'fillRect',
    'beginPath',
    'arc',
    'fill',
    'stroke',
    'moveTo',
    'lineTo',
    'fillText',
    'strokeText',
    'save',
    'restore',
    'translate',
    'scale',
    'setTransform',
    'setLineDash',
  ];

  const fakeCtx: Record<string, unknown> = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    lineJoin: '',
    // 6px per character: enough for the declutter pass to have real boxes.
    measureText: (text: string) => ({ width: text.length * 6 }),
  };

  for (const method of trackedMethods) {
    fakeCtx[method] = (...args: unknown[]) => {
      // Snapshot the alpha in effect when a stroke/fill lands, so crossfade
      // tests can assert per-batch blended alpha (globalAlpha is mutable).
      if (method === 'fill' || method === 'stroke') {
        calls.push({ method, args, alpha: fakeCtx.globalAlpha as number });
      } else {
        calls.push({ method, args });
      }
    };
  }

  const canvas = {
    getContext: () => fakeCtx,
    width: 0,
    height: 0,
    style: { width: '', height: '' },
  } as unknown as HTMLCanvasElement;

  return { canvas, calls };
}

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

/** Only the theme fields the graph canvas renderer reads; the rest of ResolvedTheme is left out. */
export function makeTheme(isDark = false): ResolvedTheme {
  return {
    isDark,
    colors: {
      categorical: ['#3b82f6', '#ef4444', '#22c55e'],
      sequential: {},
      diverging: {},
      background: isDark ? '#1a1a2e' : '#ffffff',
      text: isDark ? '#e0e0e0' : '#1a1a2e',
      gridline: '#cccccc',
      axis: '#666666',
      annotationFill: '#ffff00',
      annotationText: '#000000',
    },
    fonts: {
      family: 'Inter, sans-serif',
      mono: 'monospace',
      sizes: {
        title: 18,
        subtitle: 14,
        body: 12,
        small: 10,
        axisTick: 11,
        metricLabel: 10,
        metricValue: 22,
      },
      weights: { normal: 400, medium: 500, semibold: 600, bold: 700 },
    },
    spacing: {
      padding: 16,
      chromeGap: 4,
      chromeToChart: 12,
      chartToFooter: 8,
      axisMargin: 40,
    },
    borderRadius: 4,
    chrome: {
      eyebrow: { fontSize: 11, fontWeight: 510, color: '#06b6d4', lineHeight: 1.4 },
      title: { fontSize: 18, fontWeight: 600, color: '#1a1a2e', lineHeight: 1.2 },
      subtitle: { fontSize: 14, fontWeight: 400, color: '#666', lineHeight: 1.3 },
      source: { fontSize: 10, fontWeight: 400, color: '#999', lineHeight: 1.2 },
      byline: { fontSize: 10, fontWeight: 400, color: '#999', lineHeight: 1.2 },
      footer: { fontSize: 10, fontWeight: 400, color: '#999', lineHeight: 1.2 },
    },
  } as unknown as ResolvedTheme;
}

export function makeNode(overrides: Partial<PositionedNode> & { id: string }): PositionedNode {
  return {
    x: 0,
    y: 0,
    index: 0,
    radius: 5,
    fill: '#3b82f6',
    stroke: '#2563eb',
    strokeWidth: 1,
    label: undefined,
    labelPriority: 0.5,
    community: undefined,
    data: {},
    ...overrides,
  } as PositionedNode;
}

export function makeEdge(
  source: string,
  target: string,
  overrides?: Partial<PositionedEdge>,
): PositionedEdge {
  return {
    source,
    target,
    sourceX: 0,
    sourceY: 0,
    targetX: 100,
    targetY: 100,
    stroke: '#999',
    strokeWidth: 1,
    style: 'solid',
    data: {},
    ...overrides,
  };
}

export function makeState(overrides?: Partial<GraphRenderState>): GraphRenderState {
  return {
    nodes: [],
    edges: [],
    transform: { x: 0, y: 0, k: 1 },
    hoveredNodeId: null,
    selectedNodeIds: new Set(),
    adjacencyMap: new Map(),
    theme: makeTheme(),
    searchMatches: null,
    isGesturing: false,
    watermark: false,
    dimOpacity: 0.15,
    ...overrides,
  } as GraphRenderState;
}

// ---------------------------------------------------------------------------
// Recording canvas with property tracking
// ---------------------------------------------------------------------------

export interface PropertyChange {
  property: string;
  value: unknown;
}

export interface DrawCallWithContext {
  method: string;
  args: unknown[];
}

/**
 * Extended recording canvas that also captures property assignments
 * (fillStyle, strokeStyle, globalAlpha, etc.) interleaved with draw calls.
 * Returns a timeline of operations in order.
 */
export function createTrackingCanvas(): {
  canvas: HTMLCanvasElement;
  calls: DrawCallWithContext[];
  props: PropertyChange[];
  timeline: Array<{ type: 'call' | 'prop'; index: number }>;
} {
  const calls: DrawCallWithContext[] = [];
  const props: PropertyChange[] = [];
  const timeline: Array<{ type: 'call' | 'prop'; index: number }> = [];

  const trackedMethods = [
    'clearRect',
    'fillRect',
    'beginPath',
    'arc',
    'fill',
    'stroke',
    'moveTo',
    'lineTo',
    'fillText',
    'strokeText',
    'save',
    'restore',
    'translate',
    'scale',
    'setTransform',
    'setLineDash',
  ];

  const trackedProps = ['globalAlpha', 'fillStyle', 'strokeStyle', 'lineWidth'];
  const internalState: Record<string, unknown> = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    lineJoin: '',
    measureText: (text: string) => ({ width: text.length * 6 }),
  };

  const handler: ProxyHandler<Record<string, unknown>> = {
    get(target, prop: string) {
      if (typeof target[prop] === 'function') return target[prop];
      return internalState[prop];
    },
    set(_target, prop: string, value: unknown) {
      internalState[prop] = value;
      if (trackedProps.includes(prop)) {
        props.push({ property: prop, value });
        timeline.push({ type: 'prop', index: props.length - 1 });
      }
      return true;
    },
  };

  const fakeCtxTarget: Record<string, unknown> = {};
  for (const method of trackedMethods) {
    fakeCtxTarget[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      timeline.push({ type: 'call', index: calls.length - 1 });
    };
  }

  const fakeCtx = new Proxy(fakeCtxTarget, handler);

  const canvas = {
    getContext: () => fakeCtx,
    width: 0,
    height: 0,
    style: { width: '', height: '' },
  } as unknown as HTMLCanvasElement;

  return { canvas, calls, props, timeline };
}

export function snapshot(over: Partial<FocusSnapshot> = {}): FocusSnapshot {
  return {
    hasActive: false,
    connected: new Set(),
    searchMatches: null,
    selected: new Set(),
    ...over,
  };
}

/** GraphCanvasRenderer motion: the focus crossfade tiers, the entrance reveal and update enter and exit ghosts. */

import { describe, expect, it } from 'vitest';
import { GraphCanvasRenderer } from '../canvas-renderer';
import {
  createRecordingCanvas,
  type DrawCall,
  makeEdge,
  makeNode,
  makeState,
  snapshot,
} from './canvas-renderer.test-support';

describe('focus crossfade', () => {
  // Two edges: one connected under the hovered node, one not.
  const nodes = [
    makeNode({ id: 'a', x: 0, y: 0 }),
    makeNode({ id: 'b', x: 10, y: 10 }),
    makeNode({ id: 'c', x: 50, y: 50 }),
  ];
  const edges = [
    makeEdge('a', 'b', { sourceX: 0, sourceY: 0, targetX: 10, targetY: 10 }),
    makeEdge('b', 'c', { sourceX: 10, sourceY: 10, targetX: 50, targetY: 50 }),
  ];
  const restingFocus = snapshot();
  const hoverFocus = snapshot({ hasActive: true, connected: new Set(['a', 'b']) });

  function edgeStrokeAlphas(calls: DrawCall[]): number[] {
    return calls.filter((c) => c.method === 'stroke' && c.alpha !== undefined).map((c) => c.alpha!);
  }

  it('mid-transition edge alphas fall strictly between resting and connected tiers', () => {
    const { canvas, calls } = createRecordingCanvas();
    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(200, 200);
    renderer.render(
      makeState({
        nodes,
        edges,
        // Crossfade from resting (all default 0.3) → hover (a-b connected 1.0,
        // b-c dimmed 0.05). At t=0.5 the connected edge blends to 0.65, the
        // dimmed edge to 0.175.
        focus: { t: 0.5, prev: restingFocus, next: hoverFocus },
      }),
    );
    const alphas = edgeStrokeAlphas(calls);
    // connected a-b: lerp(0.3, 1.0, 0.5) = 0.65
    expect(alphas.some((a) => Math.abs(a - 0.65) < 1e-6)).toBe(true);
    // dimmed b-c: lerp(0.3, 0.05, 0.5) = 0.175
    expect(alphas.some((a) => Math.abs(a - 0.175) < 1e-6)).toBe(true);
    // Nothing is left at a pure tier value mid-flight.
    expect(alphas).not.toContain(0.3);
  });

  it('settled focus (t=1) uses the fast 3-bucket path at exact tier alphas', () => {
    const { canvas, calls } = createRecordingCanvas();
    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(200, 200);
    renderer.render(
      makeState({ nodes, edges, focus: { t: 1, prev: hoverFocus, next: hoverFocus } }),
    );
    const alphas = edgeStrokeAlphas(calls);
    // connected a-b at 1.0, dimmed b-c at dimOpacity/3 = 0.05.
    expect(alphas).toContain(1);
    expect(alphas.some((a) => Math.abs(a - 0.05) < 1e-6)).toBe(true);
  });

  it('dims bulk (non-neighbor) node fills under an active focus', () => {
    const { canvas, calls } = createRecordingCanvas();
    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(200, 200);
    renderer.render(
      makeState({ nodes, edges, focus: { t: 1, prev: hoverFocus, next: hoverFocus } }),
    );
    // Node c is not connected → its fill batch draws at dimOpacity (0.15).
    const fillAlphas = calls
      .filter((c) => c.method === 'fill' && c.alpha !== undefined)
      .map((c) => c.alpha!);
    expect(fillAlphas.some((a) => Math.abs(a - 0.15) < 1e-6)).toBe(true);
  });

  it('honors a custom dimOpacity for both node and edge dim tiers', () => {
    const { canvas, calls } = createRecordingCanvas();
    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(200, 200);
    renderer.render(
      makeState({
        nodes,
        edges,
        dimOpacity: 0.3,
        focus: { t: 1, prev: hoverFocus, next: hoverFocus },
      }),
    );
    const edgeAlphas = edgeStrokeAlphas(calls);
    // edge dim tier = dimOpacity/3 = 0.1
    expect(edgeAlphas.some((a) => Math.abs(a - 0.1) < 1e-6)).toBe(true);
    const fillAlphas = calls
      .filter((c) => c.method === 'fill' && c.alpha !== undefined)
      .map((c) => c.alpha!);
    // node dim tier = dimOpacity = 0.3
    expect(fillAlphas.some((a) => Math.abs(a - 0.3) < 1e-6)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Entrance reveal ramp
// ---------------------------------------------------------------------------

describe('GraphCanvasRenderer entrance', () => {
  it('mid-entrance node fills use a ramped alpha (0.6 + 0.4·t), below 1', () => {
    const { canvas, calls } = createRecordingCanvas();
    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(400, 400);

    renderer.render(
      makeState({
        nodes: [makeNode({ id: 'a', index: 0 })],
        // Global fade (no stagger): nodeT = t = 0.5 → alpha 0.6 + 0.4·0.5 = 0.8.
        entrance: { t: 0.5, stagger: false },
      }),
    );

    const fills = calls.filter((c) => c.method === 'fill' && c.alpha !== undefined);
    expect(fills.length).toBeGreaterThan(0);
    const nodeFill = fills.find((c) => (c.alpha ?? 1) < 1);
    expect(nodeFill).toBeDefined();
    expect(nodeFill!.alpha).toBeCloseTo(0.8, 5);
  });

  it('settled (t≥1) renders at full alpha — entrance is a no-op', () => {
    const { canvas, calls } = createRecordingCanvas();
    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(400, 400);

    renderer.render(
      makeState({
        nodes: [makeNode({ id: 'a', index: 0 })],
        entrance: { t: 1, stagger: false },
      }),
    );

    const fills = calls.filter((c) => c.method === 'fill' && c.alpha !== undefined);
    // No ramped (sub-1) node fill: the entrance path is skipped at t≥1.
    expect(fills.every((c) => (c.alpha ?? 1) >= 1 - 1e-9)).toBe(true);
  });

  it('edges lag 30% behind the reveal (edge alpha 0 until t>0.3)', () => {
    const { canvas, calls } = createRecordingCanvas();
    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(400, 400);

    renderer.render(
      makeState({
        nodes: [makeNode({ id: 'a', index: 0 }), makeNode({ id: 'b', index: 1, x: 100 })],
        edges: [makeEdge('a', 'b')],
        // At t=0.2 (< 0.3 lag), the edge alpha scales to 0 → invisible stroke.
        entrance: { t: 0.2, stagger: false },
      }),
    );

    // Edges are stroked before nodes; the edge stroke lands at alpha 0 (fully
    // lagged), while node strokes ramp to 0.68 (0.6 + 0.4·0.2). So the very
    // first stroke recorded is the edge, and it must be transparent.
    const strokes = calls.filter((c) => c.method === 'stroke' && c.alpha !== undefined);
    expect(strokes.length).toBeGreaterThan(0);
    expect(strokes[0].alpha).toBe(0);
    // At least one stroke (the edge) is fully lagged to 0.
    expect(strokes.some((c) => c.alpha === 0)).toBe(true);
  });

  it('past the 30% lag, edges fade in (edge alpha > 0)', () => {
    const { canvas, calls } = createRecordingCanvas();
    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(400, 400);

    renderer.render(
      makeState({
        nodes: [makeNode({ id: 'a', index: 0 }), makeNode({ id: 'b', index: 1, x: 100 })],
        edges: [makeEdge('a', 'b')],
        // t=0.65 → edgeAlpha = (0.65-0.3)/0.7 = 0.5, scaling the 0.3 default edge
        // alpha to 0.15. The first stroke (edge) is now visible.
        entrance: { t: 0.65, stagger: false },
      }),
    );

    const strokes = calls.filter((c) => c.method === 'stroke' && c.alpha !== undefined);
    expect(strokes[0].alpha).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Data-update transitions (Phase 7): enter fade + exit ghosts
// ---------------------------------------------------------------------------

describe('GraphCanvasRenderer update transitions', () => {
  it('enterAlpha dims a newly-added node (multiplied into its fill alpha)', () => {
    const { canvas, calls } = createRecordingCanvas();
    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(400, 400);

    renderer.render(
      makeState({
        nodes: [makeNode({ id: 'a', index: 0 })],
        enterAlpha: new Map([['a', 0.25]]),
      }),
    );

    const fills = calls.filter((c) => c.method === 'fill' && c.alpha !== undefined);
    const faded = fills.find((c) => Math.abs((c.alpha ?? 1) - 0.25) < 1e-6);
    expect(faded).toBeDefined();
  });

  it('a node absent from enterAlpha renders at full alpha', () => {
    const { canvas, calls } = createRecordingCanvas();
    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(400, 400);

    renderer.render(
      makeState({
        nodes: [makeNode({ id: 'a', index: 0 }), makeNode({ id: 'b', index: 1, x: 50 })],
        // Only 'a' is fading; 'b' is a survivor → full alpha.
        enterAlpha: new Map([['a', 0.5]]),
      }),
    );

    const fills = calls.filter((c) => c.method === 'fill' && c.alpha !== undefined);
    expect(fills.some((c) => Math.abs((c.alpha ?? 0) - 1) < 1e-6)).toBe(true);
    expect(fills.some((c) => Math.abs((c.alpha ?? 0) - 0.5) < 1e-6)).toBe(true);
  });

  it('exit ghosts are drawn UNDER the live marks at the ghost fade alpha', () => {
    const { canvas, calls } = createRecordingCanvas();
    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(400, 400);

    const ghostNode = makeNode({ id: 'gone', index: 0, x: 10, y: 10 });
    renderer.render(
      makeState({
        nodes: [makeNode({ id: 'a', index: 0, x: 20, y: 20 })],
        exiting: { nodes: [ghostNode], edges: [], alpha: 0.4 },
      }),
    );

    // A ghost fill lands at the ghost alpha (0.4).
    const fills = calls.filter((c) => c.method === 'fill' && c.alpha !== undefined);
    const ghostFill = fills.find((c) => Math.abs((c.alpha ?? 1) - 0.4) < 1e-6);
    expect(ghostFill).toBeDefined();

    // Ghosts paint UNDER live marks: the first fill (index-wise) is the ghost.
    const firstFillIdx = calls.findIndex((c) => c.method === 'fill');
    const liveFillIdx = calls.findIndex(
      (c) => c.method === 'fill' && Math.abs((c.alpha ?? 0) - 1) < 1e-6,
    );
    expect(firstFillIdx).toBeLessThan(liveFillIdx);
    expect(calls[firstFillIdx].alpha).toBeCloseTo(0.4, 6);
  });

  it('exit ghost edges are stroked at the faded default edge alpha', () => {
    const { canvas, calls } = createRecordingCanvas();
    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(400, 400);

    const gn1 = makeNode({ id: 'x', index: 0, x: 0, y: 0 });
    const gn2 = makeNode({ id: 'y', index: 1, x: 100, y: 100 });
    renderer.render(
      makeState({
        nodes: [makeNode({ id: 'a', index: 0, x: 20, y: 20 })],
        exiting: {
          nodes: [gn1, gn2],
          edges: [makeEdge('x', 'y')],
          alpha: 0.5,
        },
      }),
    );

    // Ghost edge stroke = light-mode default edge alpha (0.3) × ghost alpha (0.5).
    const strokes = calls.filter((c) => c.method === 'stroke' && c.alpha !== undefined);
    expect(strokes.some((c) => Math.abs((c.alpha ?? 0) - 0.15) < 1e-6)).toBe(true);
  });
});

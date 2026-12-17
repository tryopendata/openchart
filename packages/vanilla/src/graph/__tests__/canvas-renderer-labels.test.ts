/** GraphCanvasRenderer labels: the zoom budget, declutter priority and the halo on transparent backgrounds. */

import { describe, expect, it } from 'vitest';
import { GraphCanvasRenderer, labelBudget } from '../canvas-renderer';
import type { GraphRenderState, PositionedNode } from '../types';
import {
  createRecordingCanvas,
  makeNode,
  makeState,
  makeTheme,
} from './canvas-renderer.test-support';

// ---------------------------------------------------------------------------
// Tests: labelBudget
// ---------------------------------------------------------------------------

describe('labelBudget', () => {
  it('floors at 12 when zoomed out', () => {
    expect(labelBudget(0.2)).toBe(12);
    expect(labelBudget(0.05)).toBe(12);
  });

  it('scales with zoom between the bounds', () => {
    expect(labelBudget(1)).toBe(30);
    expect(labelBudget(2)).toBe(60);
  });

  it('caps at 80 however far in the camera goes', () => {
    expect(labelBudget(5)).toBe(80);
    expect(labelBudget(50)).toBe(80);
  });
});

// ---------------------------------------------------------------------------
// Tests: label halo keyed on theme.isDark (Phase 5e)
// ---------------------------------------------------------------------------

describe('label halo on transparent background', () => {
  function haloColor(isDark: boolean): string {
    const strokeStyles: string[] = [];
    const { canvas } = createRecordingCanvas();
    // Intercept strokeStyle assignments around strokeText.
    const ctx = canvas.getContext('2d') as unknown as Record<string, unknown>;
    let lastStroke = '';
    Object.defineProperty(ctx, 'strokeStyle', {
      get: () => lastStroke,
      set: (v: string) => {
        lastStroke = v;
      },
      configurable: true,
    });
    ctx.strokeText = () => strokeStyles.push(lastStroke);

    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(200, 200);
    const theme = makeTheme(isDark);
    theme.colors.background = 'transparent';
    renderer.render(
      makeState({
        // Only forced labels (hovered/selected/alwaysShowLabel/search match)
        // get a halo, so hover the node to exercise the halo path.
        nodes: [makeNode({ id: 'a', label: 'A', labelPriority: 1 })],
        hoveredNodeId: 'a',
        theme,
        transform: { x: 0, y: 0, k: 2 },
      }),
    );
    return strokeStyles[0] ?? '';
  }

  it('dark mode → dark halo behind light text', () => {
    expect(haloColor(true)).toBe('rgba(0, 0, 0, 0.7)');
  });

  it('light mode → light halo behind dark text', () => {
    expect(haloColor(false)).toBe('rgba(255, 255, 255, 0.85)');
  });
});

// ---------------------------------------------------------------------------
// Tests: label budget + declutter (Phase 6)
// ---------------------------------------------------------------------------

describe('label declutter', () => {
  function labelsDrawn(nodes: PositionedNode[], zoom: number, extra?: Partial<GraphRenderState>) {
    const { canvas, calls } = createRecordingCanvas();
    const renderer = new GraphCanvasRenderer(canvas);
    renderer.resize(4000, 4000);
    renderer.render(makeState({ nodes, transform: { x: 0, y: 0, k: zoom }, ...extra }));
    return calls.filter((c) => c.method === 'fillText').map((c) => String(c.args[0]));
  }

  it('never draws more non-forced labels than the zoom budget allows', () => {
    // 200 well-separated nodes: nothing collides, so the budget is the only cap.
    const nodes = Array.from({ length: 200 }, (_, i) =>
      makeNode({
        id: `n${i}`,
        x: (i % 20) * 180,
        y: Math.floor(i / 20) * 180,
        label: `N${i}`,
        labelPriority: 1 - i / 200,
      }),
    );
    expect(labelsDrawn(nodes, 1).length).toBe(labelBudget(1));
  });

  it('drops labels whose boxes would overlap', () => {
    // Three nodes stacked on the same point: only the first can be placed.
    const nodes = Array.from({ length: 3 }, (_, i) =>
      makeNode({ id: `n${i}`, x: 100, y: 100, label: `Node ${i}`, labelPriority: 1 - i / 10 }),
    );
    expect(labelsDrawn(nodes, 1)).toEqual(['Node 0']);
  });

  it('draws the highest-priority labels first', () => {
    const nodes = [
      makeNode({ id: 'low', x: 100, y: 100, label: 'low', labelPriority: 0.1 }),
      makeNode({ id: 'high', x: 100, y: 100, label: 'high', labelPriority: 0.9 }),
    ];
    expect(labelsDrawn(nodes, 1)).toEqual(['high']);
  });

  it('forced labels bypass both the budget and the declutter', () => {
    const nodes = [
      makeNode({ id: 'a', x: 100, y: 100, label: 'bulk', labelPriority: 0.9 }),
      // Same spot, would collide, but alwaysShowLabel sets priority to Infinity.
      makeNode({ id: 'b', x: 100, y: 100, label: 'pinned', labelPriority: Infinity }),
    ];
    const drawn = labelsDrawn(nodes, 1);
    expect(drawn).toContain('pinned');
    expect(drawn).not.toContain('bulk');
  });

  it('keeps a search match labelled over a higher-priority label in the same spot', () => {
    const nodes = [
      makeNode({ id: 'hub', x: 100, y: 100, label: 'hub', labelPriority: 0.9 }),
      makeNode({ id: 'match', x: 100, y: 100, label: 'match', labelPriority: 0.1 }),
    ];
    expect(labelsDrawn(nodes, 1, { searchMatches: new Set(['match']) })).toEqual(['match']);
  });
});

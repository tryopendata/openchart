/**
 * Canvas mark mode: the DOM contract, and the guarantee that SVG mode is
 * byte-for-byte unchanged.
 *
 * The regression guard here is as important as the canvas assertions: canvas
 * mode is opt-in, so any DOM difference in a chart that never asked for it is
 * a bug.
 */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { computeAnimationDuration } from '../animation';
import { createChart } from '../mount';
import { type CanvasStub, stubCanvas2D } from '../scatter-canvas/__tests__/canvas-stub';
import { renderStaticSVG } from '../static';

let stub: CanvasStub;

beforeEach(() => {
  stub = stubCanvas2D();
});

afterEach(() => {
  stub.restore();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

/** A scatter spec with `n` points; the backend comes from the mount `renderer` option. */
function scatterSpec(n: number): ChartSpec {
  return {
    mark: 'point',
    data: Array.from({ length: n }, (_, i) => ({
      id: `p${i}`,
      x: i,
      y: (i * 7) % 100,
    })),
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
      key: { field: 'id', type: 'nominal' },
    },
  };
}

// These suites compile and mount charts with thousands of points, so individual
// tests legitimately run past a second. Vitest's 5s default sits close enough to
// that to flake when the rest of the suite is saturating the machine -- and a
// timeout here would read as a canvas bug rather than a busy runner.
vi.setConfig({ testTimeout: 20_000 });

describe('canvas mark mode DOM contract', () => {
  it('renders a canvas and suppresses the SVG point/background/gridline output', () => {
    const container = createContainer();
    const chart = createChart(container, scatterSpec(20), {
      width: 600,
      height: 400,
      renderer: 'canvas',
    });

    const canvas = container.querySelector('canvas.oc-mark-canvas');
    expect(canvas).not.toBeNull();
    expect(canvas!.getAttribute('aria-hidden')).toBe('true');

    const svg = container.querySelector('svg') as SVGElement;
    // Points live on the canvas, not the SVG.
    expect(svg.querySelectorAll('circle.oc-mark-point').length).toBe(0);
    // The canvas paints the background full-bleed, so the SVG must not cover it.
    expect(svg.querySelector('rect[fill]')).toBeNull();
    // Gridlines move to the canvas; ticks and labels stay in the SVG.
    expect(svg.querySelectorAll('.oc-gridline').length).toBe(0);
    expect(svg.querySelectorAll('.oc-axis').length).toBeGreaterThan(0);

    chart.destroy();
  });

  it.each([
    'canvas',
    'svg',
  ] as const)('draws only requested fits in %s mode, vector export and static SVG', (renderer) => {
    const container = createContainer();
    const plain = { ...scatterSpec(3), animation: false } as const;
    const fitted: ChartSpec = {
      ...plain,
      mark: { type: 'point', trendline: { layer: 'above', stroke: '#123456', strokeWidth: 3 } },
    };
    const chart = createChart(container, fitted, { renderer });
    const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
    const lines = (root: ParentNode) =>
      Array.from(root.querySelectorAll('.oc-mark-line path'), (line) => [
        line.getAttribute('stroke'),
        line.getAttribute('stroke-width'),
        line.getAttribute('stroke-dasharray'),
      ]);
    const fits = (spec: ChartSpec) => [
      lines(container),
      lines(parse(chart.export('svg'))),
      lines(parse(renderStaticSVG(spec, { idPrefix: 'fit' }))),
    ];
    try {
      expect(!!container.querySelector('canvas')).toBe(renderer === 'canvas');
      const styled = [['#123456', '3', '4 4']];
      expect(fits(fitted)).toEqual([styled, styled, styled]);
      chart.update(plain);
      expect(fits(plain)).toEqual([[], [], []]);
    } finally {
      chart.destroy();
    }
  });

  it('puts the canvas before the SVG in DOM order and positions both', () => {
    const container = createContainer();
    const chart = createChart(container, scatterSpec(20), {
      width: 600,
      height: 400,
      renderer: 'canvas',
    });

    const canvas = container.querySelector('canvas.oc-mark-canvas') as HTMLCanvasElement;
    const svg = container.querySelector('svg') as SVGElement;

    // Canvas earlier in document order => painted underneath...
    expect(canvas.compareDocumentPosition(svg) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    // ...but only because both are positioned. A static SVG would lose to the
    // absolutely-positioned canvas regardless of order.
    expect(canvas.style.position).toBe('absolute');
    expect((svg as SVGElement & ElementCSSInlineStyle).style.position).toBe('relative');

    chart.destroy();
  });

  it('lets pointer events through to the canvas while keeping chrome interactive', () => {
    const container = createContainer();
    const chart = createChart(container, scatterSpec(20), {
      width: 600,
      height: 400,
      renderer: 'canvas',
      chrome: { title: 'Canvas scatter' },
    });

    const svg = container.querySelector('svg') as SVGElement & ElementCSSInlineStyle;
    expect(svg.style.pointerEvents).toBe('none');

    const chrome = svg.querySelector('.oc-chrome') as SVGElement & ElementCSSInlineStyle;
    expect(chrome).not.toBeNull();
    expect(chrome.style.pointerEvents).toBe('auto');

    chart.destroy();
  });

  it('names the graphic in the SVG while the canvas is hidden', () => {
    const container = createContainer();
    const chart = createChart(container, scatterSpec(20), {
      width: 600,
      height: 400,
      renderer: 'canvas',
    });

    const svg = container.querySelector('svg') as SVGElement;
    expect(svg.getAttribute('role')).toBe('group');
    expect(svg.querySelector('.oc-graphic[role="img"]')?.getAttribute('aria-label')).toBe(
      'Scatter plot (20 data points)',
    );

    chart.destroy();
  });

  it('removes the canvas on destroy', () => {
    const container = createContainer();
    const chart = createChart(container, scatterSpec(20), {
      width: 600,
      height: 400,
      renderer: 'canvas',
    });
    expect(container.querySelector('canvas.oc-mark-canvas')).not.toBeNull();

    chart.destroy();
    expect(container.querySelector('canvas.oc-mark-canvas')).toBeNull();
  });

  it('does not leak a second canvas across re-renders', () => {
    const container = createContainer();
    const chart = createChart(container, scatterSpec(20), {
      width: 600,
      height: 400,
      renderer: 'canvas',
    });

    chart.update(scatterSpec(25));
    expect(container.querySelectorAll('canvas.oc-mark-canvas').length).toBe(1);

    chart.destroy();
  });

  it('keeps the recreated canvas beneath retained SVG chrome after updates and resizes', () => {
    const container = createContainer();
    const chart = createChart(container, scatterSpec(20), { renderer: 'canvas' });
    const svg = container.querySelector('svg')!;

    for (const update of [() => chart.update(scatterSpec(25)), () => chart.resize()]) {
      update();
      expect(container.querySelector('svg')).toBe(svg);
      const canvas = container.querySelector('canvas.oc-mark-canvas')!;
      expect(canvas.compareDocumentPosition(svg) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    }

    chart.destroy();
  });
});

describe('canvas entrance completion clock', () => {
  // The DOM-counting estimate in computeAnimationDuration sees no point
  // elements in canvas mode, so the cleanup timer is driven by an explicit
  // totalMs override instead. Everything downstream of that timer misbehaves
  // when it fires early: cleanupAnimations is nulled, a deferred resize
  // replays into a teardown, and update() slips past the entrance-in-flight
  // gate while the canvas tween is still writing alpha.
  //
  // Since the stagger budget dropped to 300ms the canvas entrance
  // (budget + one point's fade) finishes INSIDE the DOM-derived estimate, so
  // the override is now defensive rather than corrective and the old
  // "outlasts the naive estimate" probe no longer has a window to sit in.
  // What still has to hold is that oc-animate survives the whole entrance.
  //
  // The old version of these tests ran under fake timers with no rAF control,
  // so the entrance never ticked and "still in flight" was indistinguishable
  // from "clock never started". This harness drives BOTH clocks: a manual rAF
  // pump for the scheduler and fake timers for the cleanup setTimeout.
  function withEntranceClocks(
    fn: (pump: (timestamp: number) => void, pendingFrames: () => number) => void,
  ) {
    vi.useFakeTimers();
    const rafCallbacks = new Map<number, FrameRequestCallback>();
    let nextRafId = 1;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
      const id = nextRafId++;
      rafCallbacks.set(id, cb);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
      rafCallbacks.delete(id);
    });
    const pump = (timestamp: number) => {
      const cbs = Array.from(rafCallbacks.values());
      rafCallbacks.clear();
      for (const cb of cbs) cb(timestamp);
    };
    try {
      fn(pump, () => rafCallbacks.size);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  }

  // A t=0 probe passes trivially and would miss all of it, so probe MID-WINDOW.
  it('keeps the entrance in flight for the whole canvas window', () => {
    withEntranceClocks((pump, pendingFrames) => {
      const container = createContainer();
      const chart = createChart(
        container,
        { ...scatterSpec(4000), animation: true },
        {
          width: 600,
          height: 400,
          renderer: 'canvas',
        },
      );

      const svg = container.querySelector('svg') as SVGElement;
      // The naive estimate is what the timer WOULD have used. It now overruns
      // the real entrance rather than undercutting it.
      const naive = computeAnimationDuration(svg);

      // 300ms in: inside the 300ms stagger budget, so the sweep is still
      // running. Drive the scheduler frame-by-frame alongside the timer clock.
      pump(0);
      for (let t = 50; t <= 300; t += 50) {
        vi.advanceTimersByTime(50);
        pump(t);
      }
      expect(naive).toBeGreaterThan(300);
      // The entrance is genuinely mid-flight: the scheduler re-queued a frame...
      expect(pendingFrames()).toBeGreaterThan(0);
      // ...and oc-animate has not been torn down by the (naive) cleanup timer.
      expect(svg.classList.contains('oc-animate')).toBe(true);

      chart.destroy();
    });
  });

  it('does eventually clear the entrance', async () => {
    let done: { svg: SVGElement; destroy: () => void } | undefined;
    withEntranceClocks((pump) => {
      const container = createContainer();
      const chart = createChart(
        container,
        { ...scatterSpec(4000), animation: true },
        {
          width: 600,
          height: 400,
          renderer: 'canvas',
        },
      );
      const svg = container.querySelector('svg') as SVGElement;

      // Past the clamped stagger budget (300ms) + fade + annotation delay + buffer.
      pump(0);
      for (let t = 250; t <= 5000; t += 250) {
        vi.advanceTimersByTime(250);
        pump(t);
      }
      done = { svg, destroy: () => chart.destroy() };
    });
    // Cleanup completes through the canvas entrance's `finished` promise,
    // which settles a few microtasks after the fallback timer fires.
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(done?.svg.classList.contains('oc-animate')).toBe(false);
    done?.destroy();
  });
});

describe('SVG mode is unchanged (regression guard)', () => {
  it('emits no canvas and a full SVG when renderer is unset', () => {
    const container = createContainer();
    const chart = createChart(container, scatterSpec(20), { width: 600, height: 400 });

    expect(container.querySelector('canvas.oc-mark-canvas')).toBeNull();

    const svg = container.querySelector('svg') as SVGElement & ElementCSSInlineStyle;
    expect(svg.querySelectorAll('circle.oc-mark-point').length).toBeGreaterThan(0);
    expect(svg.querySelectorAll('.oc-gridline').length).toBeGreaterThan(0);
    // No pointer-events or position overrides in SVG mode.
    expect(svg.style.pointerEvents).toBe('');
    expect(svg.style.position).toBe('');

    chart.destroy();
  });

  it('produces an identical DOM signature with renderer unset vs renderer:"svg"', () => {
    const containerA = createContainer();
    const chartA = createChart(containerA, scatterSpec(20), { width: 600, height: 400 });
    const a = (containerA.querySelector('svg') as SVGElement).innerHTML;

    const containerB = createContainer();
    const chartB = createChart(containerB, scatterSpec(20), {
      width: 600,
      height: 400,
      renderer: 'svg',
    });
    const b = (containerB.querySelector('svg') as SVGElement).innerHTML;

    // Generated ids (clip paths, gradients) use a monotonic counter, so
    // normalize them before comparing.
    const normalize = (s: string) => s.replace(/oc-(clip|grad|pattern)-\d+/g, 'oc-$1-N');
    expect(normalize(a)).toBe(normalize(b));

    chartA.destroy();
    chartB.destroy();
  });

  it('stays on SVG below the auto threshold', () => {
    // The regression that matters most: auto promotion must not reach down and
    // change how an ordinary small scatter renders.
    const container = createContainer();
    const chart = createChart(container, scatterSpec(500), { width: 600, height: 400 });

    expect(container.querySelector('canvas.oc-mark-canvas')).toBeNull();
    expect(
      (container.querySelector('svg') as SVGElement).querySelectorAll('circle.oc-mark-point')
        .length,
    ).toBeGreaterThan(0);

    chart.destroy();
  });

  it('promotes to canvas above the auto threshold with no renderer option set', () => {
    // The blog-morph configuration: `mark: 'point'`, nothing else asked for.
    const container = createContainer();
    const chart = createChart(container, scatterSpec(1500), { width: 600, height: 400 });

    expect(container.querySelector('canvas.oc-mark-canvas')).not.toBeNull();
    expect(
      (container.querySelector('svg') as SVGElement).querySelectorAll('circle.oc-mark-point')
        .length,
    ).toBe(0);

    chart.destroy();
  });
});

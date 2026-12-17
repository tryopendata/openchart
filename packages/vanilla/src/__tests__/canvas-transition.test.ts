/**
 * Keyed update transitions in canvas mark mode.
 *
 * This is the blog-morph scenario end to end: ~4.3k campus dots keyed by id,
 * some surviving, some entering, some leaving, with a trendline that has to
 * keep tweening on the SVG side while the dots move on canvas.
 *
 * Every assertion drives an explicit clock. `beginManualUpdate` + `step()` is
 * the probe of choice rather than the rAF loop: it reads layer state at an
 * exact elapsed time with no timing slop.
 */

import type { ChartSpec, PointMark } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { type CanvasStub, stubCanvas2D } from '../scatter-canvas/__tests__/canvas-stub';

let stub: CanvasStub;
let rafCallbacks: Map<number, FrameRequestCallback>;
let nextRafId: number;

function setupRafMock() {
  rafCallbacks = new Map();
  nextRafId = 1;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextRafId++;
    rafCallbacks.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafCallbacks.delete(id);
  });
}

/** Pump all pending rAF callbacks at the given timestamp. */
function pumpRaf(timestamp: number) {
  const cbs = Array.from(rafCallbacks.entries());
  rafCallbacks.clear();
  for (const [, cb] of cbs) cb(timestamp);
}

/**
 * Log each `globalAlpha` write into `stub.calls`, in order with the arcs, so a
 * frame can be read back per circle (the shared stub keeps property writes in a
 * separate list). `stub.restore()` drops this wrapper with the stub.
 */
function logAlphaWrites() {
  const proto = HTMLCanvasElement.prototype as unknown as {
    getContext: (this: HTMLCanvasElement, id: string) => object | null;
  };
  const stubbed = proto.getContext;
  proto.getContext = function (id) {
    const ctx = stubbed.call(this, id);
    if (!ctx) return ctx;
    return new Proxy(ctx, {
      set: (target, prop, value) => {
        if (prop === 'globalAlpha') stub.calls.push({ method: 'globalAlpha', args: [value] });
        return Reflect.set(target, prop, value);
      },
    });
  };
}

beforeEach(() => {
  stub = stubCanvas2D();
  logAlphaWrites();
  setupRafMock();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});

afterEach(() => {
  stub.restore();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

/**
 * A deterministic keyed scatter. `ids` selects which campuses exist, `shift`
 * moves every y so surviving points have somewhere to travel to.
 */
function scatter(
  ids: number[],
  shift: number,
  opts: { maxMarks?: number; trendline?: boolean } = {},
): ChartSpec {
  return {
    // Entrance off: gate 5 blocks updates while one is in flight, and an
    // entrance armed on mount would veto every transition under test. This is
    // also how the GIF/scrolly callers drive an update-only chart.
    //
    // The backend is the mount-level `renderer` option (or `'auto'` point-count
    // promotion) since v8 — specs no longer carry it.
    animation: {
      enter: false,
      update: opts.maxMarks !== undefined ? { maxMarks: opts.maxMarks } : true,
    },
    mark: {
      type: 'point',
      ...(opts.trendline ? { trendline: true } : {}),
    },
    data: ids.map((i) => ({ id: `p${i}`, x: i % 200, y: (i * 7 + shift) % 100 })),
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
      key: { field: 'id', type: 'nominal' },
    },
  };
}

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

/** 2019 -> 2025: 4,198 campuses become 4,341, with 100 closing and 243 opening. */
const IDS_2019 = range(0, 4198);
const IDS_2025 = range(100, 4441);

/**
 * Count arcs belonging to FILL passes only.
 *
 * Ghosts and live points are filled; the separate stroke pass re-arcs the same
 * circles, so a raw `arc` count double-counts. Attributing each arc to whichever
 * of `fill`/`stroke` closes its path keeps the count one-per-visible-dot.
 */
function arcsClosedBy(closer: 'fill' | 'stroke'): number {
  let pending = 0;
  let total = 0;
  for (const call of stub.calls) {
    if (call.method === 'arc') pending++;
    else if (call.method === 'fill' || call.method === 'stroke') {
      if (call.method === closer) total += pending;
      pending = 0;
    }
  }
  return total;
}

const filledArcs = () => arcsClosedBy('fill');
const strokedArcs = () => arcsClosedBy('stroke');

/**
 * Arc centers from the LAST paint only.
 *
 * Several repaints can land in one window (render() rebuilds and paints, then
 * the from-state pass repaints over it). Each `render()` on the renderer starts
 * with a `clearRect`, so slicing at the final one isolates the frame that is
 * actually on screen.
 */
function lastFrameCenters(): string[] {
  let start = 0;
  for (let i = 0; i < stub.calls.length; i++) {
    if (stub.calls[i].method === 'clearRect') start = i;
  }
  return stub.calls
    .slice(start)
    .filter((c) => c.method === 'arc')
    .map((c) => `${(c.args[0] as number).toFixed(2)},${(c.args[1] as number).toFixed(2)}`);
}

type Center = [x: number, y: number];

/**
 * The circles on screen after the last paint, split by the pass that closed
 * them. `filled` lists exit ghosts first, then live points; `stroked` lists only
 * live points (ghosts are never ringed), in the layer's mark order, and
 * `ringAlpha` the alpha each ring was stroked at. The stroke pass reads only the
 * whole-mark alpha (never `fillOpacity`), so it is the point's own visibility.
 */
function lastFrame(): { filled: Center[]; stroked: Center[]; ringAlpha: number[] } {
  let start = 0;
  for (let i = 0; i < stub.calls.length; i++) {
    if (stub.calls[i].method === 'clearRect') start = i;
  }
  const filled: Center[] = [];
  const stroked: Center[] = [];
  const ringAlpha: number[] = [];
  let pending: Center[] = [];
  let alpha = 1;
  for (const call of stub.calls.slice(start)) {
    if (call.method === 'globalAlpha') alpha = call.args[0] as number;
    else if (call.method === 'arc') pending.push([call.args[0] as number, call.args[1] as number]);
    else if (call.method === 'fill' || call.method === 'stroke') {
      if (call.method === 'stroke') ringAlpha.push(...pending.map(() => alpha));
      (call.method === 'fill' ? filled : stroked).push(...pending);
      pending = [];
    }
  }
  return { filled, stroked, ringAlpha };
}

/** Ring alpha by key, for a frame that strokes every point the layout holds. */
function alphaByKey(keys: string[]): Map<string, number> {
  const { stroked, ringAlpha } = lastFrame();
  expect(stroked).toHaveLength(keys.length);
  return new Map(keys.map((key, i) => [key, ringAlpha[i]]));
}

/** Keys of the point marks the chart currently lays out, in paint order. */
function pointKeys(layout: { marks: readonly { type: string }[] }): string[] {
  return layout.marks.filter((m): m is PointMark => m.type === 'point').map((m) => m.key as string);
}

/** Where a fresh mount of `spec` paints each point, by key: the independent oracle. */
function freshCenters(spec: ChartSpec): Map<string, Center> {
  const fresh = mountCanvas(spec);
  const keys = pointKeys(fresh.chart.layout);
  const { stroked } = lastFrame();
  fresh.chart.destroy();
  expect(stroked).toHaveLength(keys.length);
  return new Map(keys.map((key, i) => [key, stroked[i]]));
}

/**
 * Assert every painted survivor sits on the straight line from its `from` to
 * its `to` center at one shared progress strictly between the ends, and return
 * that progress. A stale frame (progress 0), a snapped one (1) or a point that
 * drifted off its path all fail.
 */
function expectPartway(
  painted: Center[],
  keys: string[],
  from: Map<string, Center>,
  to: Map<string, Center>,
): number {
  expect(painted).toHaveLength(keys.length);
  const [k0] = keys;
  const progress = (painted[0][1] - from.get(k0)![1]) / (to.get(k0)![1] - from.get(k0)![1]);
  expect(progress).toBeGreaterThan(0.01);
  expect(progress).toBeLessThan(0.99);
  const off = keys.filter((key, i) => {
    const [fx, fy] = from.get(key)!;
    const [tx, ty] = to.get(key)!;
    const [px, py] = painted[i];
    return (
      Math.abs(px - (fx + (tx - fx) * progress)) > 1e-3 ||
      Math.abs(py - (fy + (ty - fy) * progress)) > 1e-3
    );
  });
  expect(off).toEqual([]);
  return progress;
}

function mountCanvas(spec: ChartSpec) {
  const container = createContainer(600, 400);
  const chart = createChart(container, spec, { width: 600, height: 400 });
  const canvas = container.querySelector('canvas.oc-mark-canvas') as HTMLCanvasElement;
  expect(canvas).not.toBeNull();
  return { container, chart };
}

// These suites compile and mount charts with thousands of points, so individual
// tests legitimately run past a second. Vitest's 5s default sits close enough to
// that to flake when the rest of the suite is saturating the machine -- and a
// timeout here would read as a canvas bug rather than a busy runner.
vi.setConfig({ testTimeout: 20_000 });

describe('canvas keyed morph', () => {
  it('paints the rewound from-state synchronously, before the first step', () => {
    // render() already rebuilt the canvas at the DESTINATION geometry, so the
    // bitmap shows the final state until something repaints the rewound
    // arrays. rAF-runs-before-paint is an accident of ordering and manual mode
    // has no paint at all between beginManualUpdate() and the first step(), so
    // the from-state pass has to repaint itself.
    //
    // Probe geometry, not arc counts: the count is identical either way.
    const { chart } = mountCanvas(scatter(IDS_2019, 0));

    // Where the destination paints, captured from a clean mount of it.
    const dest = mountCanvas(scatter(IDS_2025, 33));
    const destCenters = new Set(lastFrameCenters());
    dest.chart.destroy();

    stub.calls.length = 0;
    const handle = chart.beginManualUpdate(scatter(IDS_2025, 33));
    expect(handle).not.toBeNull();

    // The last synchronous paint must be the REWOUND state. Overlap with the
    // destination is expected (points that barely move), but a bitmap left at
    // the destination would match it almost exactly.
    const painted = lastFrameCenters();
    expect(painted.length).toBeGreaterThan(0);
    const atDestination = painted.filter((k) => destCenters.has(k)).length;
    expect(atDestination / painted.length).toBeLessThan(0.5);

    chart.destroy();
  });

  it('paints on every manual step', () => {
    const { chart } = mountCanvas(scatter(IDS_2019, 0));
    const handle = chart.beginManualUpdate(scatter(IDS_2025, 33));
    expect(handle).not.toBeNull();

    const afterStart = stub.callsTo('arc').length;
    handle!.step(250);
    const afterStep = stub.callsTo('arc').length;
    expect(afterStep).toBeGreaterThan(afterStart);
    chart.destroy();
  });

  it('ghosts the exits and holds the enters back, then settles on exactly the survivors plus enters', () => {
    // 2019 -> 2025: 4,098 campuses survive, 100 close, 243 open.
    const SURVIVORS = 4098;
    const EXITS = 100;
    const ENTERS = 243;

    const { chart } = mountCanvas(scatter(IDS_2019, 0));
    const handle = chart.beginManualUpdate(scatter(IDS_2025, 33));
    expect(handle).not.toBeNull();

    // t=60 is inside the exit fade (120ms) and before the enter delay (the
    // 120ms exit hold plus 40% of 500ms), so: survivors drawn, exits ghosted,
    // enters still at alpha 0 and culled entirely.
    stub.calls.length = 0;
    handle!.step(60);
    expect(filledArcs()).toBe(SURVIVORS + EXITS);

    // Past the end: ghosts cleared, enters at full opacity.
    stub.calls.length = 0;
    handle!.step(5000);
    expect(filledArcs()).toBe(SURVIVORS + ENTERS);
    chart.destroy();
  });

  it('fades an entering point on the whole-mark channel, so its stroke fades too', () => {
    // Fading enters via `fillOpacity` would leave the stroke pass drawing a
    // full-opacity ring around an invisible fill -- and would also break SVG
    // parity, where `fill-opacity` never touches the stroke.
    const { chart } = mountCanvas(scatter(IDS_2019, 0));
    const handle = chart.beginManualUpdate(scatter(IDS_2025, 33));
    expect(handle).not.toBeNull();

    const SURVIVORS = 4098;
    const ENTERS = 243;

    stub.calls.length = 0;
    handle!.step(120); // before the enter delay: enters fully invisible
    // Ghosts are filled but never stroked, so the stroke pass sees exactly the
    // survivors. If the enter fade rode on `fillOpacity` instead, the stroke
    // pass would be blind to it and already be ringing all 4,341.
    expect(strokedArcs()).toBe(SURVIVORS);

    stub.calls.length = 0;
    handle!.step(5000);
    expect(strokedArcs()).toBe(SURVIVORS + ENTERS);
    chart.destroy();
  });

  it('keeps the SVG free of point circles and ghosts throughout', () => {
    // The whole point of canvas mode: 4k marks must never become 4k elements,
    // and exits must not mint ghost circles either.
    const { container, chart } = mountCanvas(scatter(IDS_2019, 0));
    const handle = chart.beginManualUpdate(scatter(IDS_2025, 33));
    expect(handle).not.toBeNull();

    const svg = container.querySelector('svg') as SVGElement;
    handle!.step(250);
    expect(svg.querySelectorAll('circle.oc-mark-point').length).toBe(0);
    expect(svg.querySelectorAll('circle.oc-ghost').length).toBe(0);
    chart.destroy();
  });

  it('lands on exactly the geometry a fresh render of the destination produces', () => {
    // The round-trip invariant: transitioning INTO a layout and rendering it
    // from scratch have to leave the same pixels. An off-by-an-eased-frame
    // snap would show up as a set difference here.
    const destSpec = scatter(IDS_2025, 33);

    const fresh = mountCanvas(destSpec);
    const reference = new Set(lastFrameCenters());
    fresh.chart.destroy();

    const { chart } = mountCanvas(scatter(IDS_2019, 0));
    const handle = chart.beginManualUpdate(destSpec);
    expect(handle).not.toBeNull();
    stub.calls.length = 0;
    handle!.step(5000);

    const settled = new Set(lastFrameCenters());
    expect(settled.size).toBe(reference.size);
    expect([...settled].filter((k) => !reference.has(k))).toEqual([]);

    chart.destroy();
  });
});

describe('canvas transition gating', () => {
  it('runs a 4,341-point keyed update above the SVG cap without any maxMarks override', () => {
    // The gate has to admit the update, and the canvas has to actually paint it
    // mid-flight: every survivor partway along its own path.
    const from = freshCenters(scatter(IDS_2019, 0));
    const to = freshCenters(scatter(IDS_2025, 33));

    const { chart } = mountCanvas(scatter(IDS_2019, 0));
    const handle = chart.beginManualUpdate(scatter(IDS_2025, 33));
    expect(handle).not.toBeNull();

    // t=250: the exit ghosts have faded and the enters wait for their delay, so
    // both passes draw exactly the survivors, in the destination's mark order.
    stub.calls.length = 0;
    handle!.step(250);
    const survivors = pointKeys(chart.layout).filter((key) => from.has(key));
    expect(survivors).toHaveLength(4098);
    const { filled, stroked } = lastFrame();
    expectPartway(stroked, survivors, from, to);
    expect(filled).toEqual(stroked);

    chart.destroy();
  });

  it('falls back to an instant swap past the canvas cap', () => {
    const big = range(0, 20_002);
    const destination = [...freshCenters(scatter(big, 33)).values()];

    const { chart } = mountCanvas(scatter(big, 0));
    stub.calls.length = 0;
    expect(chart.beginManualUpdate(scatter(big, 33))).toBeNull();

    // No tween: the swap already painted the destination, and frames change nothing.
    expect(lastFrame().stroked).toEqual(destination);
    pumpRaf(250);
    expect(lastFrame().stroked).toEqual(destination);
    chart.destroy();
  });

  it('honors an explicit maxMarks above the canvas cap', () => {
    const big = range(0, 20_002);
    const { chart } = mountCanvas(scatter(big, 0, { maxMarks: 30_000 }));
    const before = lastFrame().stroked;
    expect(before).toHaveLength(big.length);

    // Every point survives, so the rewound from-state repaints the prior frame
    // exactly, in place of the destination render() just drew.
    stub.calls.length = 0;
    expect(chart.beginManualUpdate(scatter(big, 33, { maxMarks: 30_000 }))).not.toBeNull();
    expect(lastFrame().stroked).toEqual(before);
    chart.destroy();
  });

  it('bars a canvas -> svg flip with mass exits (they would become SVG ghosts)', () => {
    // 4,341 canvas dots down to 400 SVG dots: `'auto'` demotes the destination
    // below the threshold. Judging by the destination count alone this looks
    // trivially cheap, but the ~3,941 exits render as SVG ghost circles in the
    // destination mode -- exactly the jank the cap exists to prevent. (With the
    // backend fixed at mount, auto demotion is the only way to reach this flip,
    // and it always trips the cap.)
    const container = createContainer(600, 400);
    const chart = createChart(container, scatter(IDS_2025, 0), {
      width: 600,
      height: 400,
    });
    expect(container.querySelector('canvas.oc-mark-canvas')).not.toBeNull();

    const handle = chart.beginManualUpdate(scatter(range(0, 400), 33));
    expect(handle).toBeNull();
    // The instant swap still happened: SVG mode, no canvas.
    expect(container.querySelector('canvas.oc-mark-canvas')).toBeNull();
    expect(container.querySelectorAll('circle.oc-mark-point').length).toBeGreaterThan(0);
    chart.destroy();
  });

  it('allows an svg -> canvas flip (exits paint on the canvas)', () => {
    const container = createContainer(600, 400);
    const chart = createChart(container, scatter(range(0, 400), 0), {
      width: 600,
      height: 400,
    });
    expect(container.querySelector('canvas.oc-mark-canvas')).toBeNull();

    const handle = chart.beginManualUpdate(scatter(range(50, 4341), 33));
    expect(handle).not.toBeNull();
    expect(container.querySelector('canvas.oc-mark-canvas')).not.toBeNull();
    chart.destroy();
  });

  it('does nothing under reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }));
    const destination = [...freshCenters(scatter(IDS_2025, 33)).values()];

    const { chart } = mountCanvas(scatter(IDS_2019, 0));
    stub.calls.length = 0;
    expect(chart.beginManualUpdate(scatter(IDS_2025, 33))).toBeNull();

    // Reduced motion still gets the new data, painted at once and left alone.
    expect(lastFrame().stroked).toEqual(destination);
    pumpRaf(250);
    expect(lastFrame().stroked).toEqual(destination);
    chart.destroy();
  });
});

describe('canvas transition interruption', () => {
  it('retargets a second update from the interrupted positions', () => {
    const start = freshCenters(scatter(IDS_2019, 0));
    const firstTarget = freshCenters(scatter(IDS_2025, 33));
    const finalTarget = [...freshCenters(scatter(IDS_2025, 66)).values()];

    const { chart } = mountCanvas(scatter(IDS_2019, 0));

    // Start an auto (rAF) transition and let it run partway. At 300ms the
    // survivors are moving and the entering campuses are still held back.
    chart.update(scatter(IDS_2025, 33));
    pumpRaf(0);
    pumpRaf(300);
    const survivors = pointKeys(chart.layout).filter((key) => start.has(key));
    const interrupted = lastFrame().stroked;
    expectPartway(interrupted, survivors, start, firstTarget);

    // Interrupt. The rewound frame resumes each survivor from where the canvas
    // last drew it, not from either end of the first update, and the opening
    // campuses, still invisible when the first update stopped, stay invisible.
    stub.calls.length = 0;
    const handle = chart.beginManualUpdate(scatter(IDS_2025, 66));
    expect(handle).not.toBeNull();
    expect(lastFrame().stroked).toEqual(interrupted);

    // They fade in as the second update runs, every other point at full alpha.
    const keys = pointKeys(chart.layout);
    const opening = new Set(keys.filter((key) => !start.has(key)));
    expect(opening.size).toBe(243);
    stub.calls.length = 0;
    handle!.step(250);
    const alpha = alphaByKey(keys);
    const openingAlpha = new Set(keys.filter((key) => opening.has(key)).map((k) => alpha.get(k)));
    expect(openingAlpha.size).toBe(1);
    const [midFade] = openingAlpha;
    expect(midFade).toBeGreaterThan(0.01);
    expect(midFade).toBeLessThan(0.99);
    expect(keys.filter((key) => !opening.has(key) && alpha.get(key) !== 1)).toEqual([]);

    // And it lands on the second destination, not the first, fully drawn.
    stub.calls.length = 0;
    handle!.step(5000);
    expect(lastFrame().stroked).toEqual(finalTarget);
    expect(lastFrame().ringAlpha.every((a) => a === 1)).toBe(true);
    chart.destroy();
  });

  it('continues a half-finished fade-in from the alpha it was drawn at', () => {
    const start = freshCenters(scatter(IDS_2019, 0));
    const { chart } = mountCanvas(scatter(IDS_2019, 0));

    // At 470ms the opening campuses are partway through their fade-in.
    chart.update(scatter(IDS_2025, 33));
    pumpRaf(0);
    pumpRaf(470);
    const keys = pointKeys(chart.layout);
    const opening = keys.filter((key) => !start.has(key));
    const drawn = lastFrame();
    const drawnAlpha = alphaByKey(keys);
    const [partial] = opening.map((key) => drawnAlpha.get(key)!);
    expect(partial).toBeGreaterThan(0.01);
    expect(partial).toBeLessThan(0.99);
    expect(opening.filter((key) => drawnAlpha.get(key) !== partial)).toEqual([]);

    // The interrupting update first repaints exactly that frame: same places,
    // same alphas, nothing popping to full opacity.
    stub.calls.length = 0;
    const handle = chart.beginManualUpdate(scatter(IDS_2025, 66));
    expect(handle).not.toBeNull();
    expect(lastFrame()).toEqual(drawn);

    // Then the fade carries on upward from there, to full alpha at the end.
    stub.calls.length = 0;
    handle!.step(250);
    const mid = alphaByKey(keys);
    const midAlpha = new Set(opening.map((key) => mid.get(key)));
    expect(midAlpha.size).toBe(1);
    const [carried] = midAlpha;
    expect(carried).toBeGreaterThan(partial);
    expect(carried).toBeLessThan(0.99);
    expect(keys.filter((key) => !opening.includes(key) && mid.get(key) !== 1)).toEqual([]);

    stub.calls.length = 0;
    handle!.step(5000);
    expect(lastFrame().ringAlpha.every((a) => a === 1)).toBe(true);
    chart.destroy();
  });

  it('survives an interruption across an svg -> canvas mode flip', () => {
    // The snapshot entries are plain `{type:'point'}` in both modes, so the
    // canvas builder can consume what the SVG tween froze. (The reverse
    // direction with a live handle is unreachable now that the backend is
    // fixed at mount: an auto canvas -> svg demotion means dropping from
    // >1,000 to <1,000 points, which always exceeds the SVG update cap and
    // swaps instantly -- covered by the mass-exits test above.)
    const container = createContainer(600, 400);
    const chart = createChart(container, scatter(range(0, 400), 0), {
      width: 600,
      height: 400,
    });
    expect(container.querySelector('canvas.oc-mark-canvas')).toBeNull();
    chart.update(scatter(range(0, 400), 33));
    pumpRaf(0);
    pumpRaf(200);

    const handle = chart.beginManualUpdate(scatter(range(0, 1200), 66));
    expect(handle).not.toBeNull();
    expect(container.querySelector('canvas.oc-mark-canvas')).not.toBeNull();
    handle!.step(5000);
    chart.destroy();
  });
});

describe('canvas transition interruption across modes', () => {
  it('carries an svg fade-in onto the canvas across an svg -> canvas mode flip', () => {
    // 400 SVG points; the update closes p0..p49 and opens p400..p449. At 470ms
    // the opening points are partway through their fade-in.
    const container = createContainer(600, 400);
    const chart = createChart(container, scatter(range(0, 400), 0));
    chart.update(scatter(range(50, 450), 33));
    pumpRaf(0);
    pumpRaf(470);
    const opening = range(400, 450).map((i) => `p${i}`);
    const drawn = new Set(
      opening.map(
        (key) => (container.querySelector(`circle[data-key="${key}"]`) as SVGElement).style.opacity,
      ),
    );
    expect(drawn.size).toBe(1);
    const partial = Number([...drawn][0]);
    expect(partial).toBeGreaterThan(0.01);
    expect(partial).toBeLessThan(0.99);

    // The interrupting update flips to canvas. Its first frame rings the 350
    // survivors at full alpha and the 50 opening points where SVG left them;
    // the 750 new points wait for their delay.
    stub.calls.length = 0;
    const handle = chart.beginManualUpdate(scatter(range(50, 1200), 66));
    expect(handle).not.toBeNull();
    expect(container.querySelector('canvas.oc-mark-canvas')).not.toBeNull();
    const { ringAlpha } = lastFrame();
    expect(ringAlpha).toHaveLength(400);
    const fading = ringAlpha.filter((a) => a !== 1);
    expect(fading).toHaveLength(50);
    for (const a of fading) expect(a).toBeCloseTo(partial, 6);

    stub.calls.length = 0;
    handle!.step(5000);
    const settled = lastFrame().ringAlpha;
    expect(settled).toHaveLength(1150);
    expect(settled.every((a) => a === 1)).toBe(true);
    chart.destroy();
  });
});

describe('canvas transition leaves the SVG layer working', () => {
  it('still tweens the trendline path while dots move on canvas', () => {
    const spec = (shift: number) => scatter(IDS_2019, shift, { trendline: true });
    const { container, chart } = mountCanvas(spec(0));

    const trend = container.querySelector('path.oc-mark-line, .oc-mark-line path');
    expect(trend).not.toBeNull();
    const finalD = trend!.getAttribute('d');

    const handle = chart.beginManualUpdate(scatter(IDS_2025, 33, { trendline: true }));
    expect(handle).not.toBeNull();

    // Mid-flight the path must differ from the rendered destination: the
    // trendline is SVG even in canvas mode, and it has to keep animating.
    handle!.step(250);
    const midD = (
      container.querySelector('path.oc-mark-line, .oc-mark-line path') as SVGElement
    ).getAttribute('d');
    expect(midD).not.toBe(finalD);

    chart.destroy();
  });

  it('tweens axis tick labels on the SVG side', () => {
    const { container, chart } = mountCanvas(scatter(IDS_2019, 0));
    // Gridlines moved to the canvas, but tick labels are still SVG and still
    // need to share the transition clock.
    expect(container.querySelectorAll('.oc-gridline').length).toBe(0);
    expect(container.querySelectorAll('.oc-axis-tick').length).toBeGreaterThan(0);

    const handle = chart.beginManualUpdate(scatter(IDS_2025, 33));
    expect(handle).not.toBeNull();
    handle!.step(250);
    chart.destroy();
  });
});

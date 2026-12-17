/**
 * Shared setup for the canvas keyed-update suites: the campus scatter they
 * morph and a reader for the frame the recording canvas stub last painted.
 * Used by `__tests__/canvas-transition.test.ts` and
 * `interrupted-canvas-point-exit.test.ts`.
 */

import type { ChartSpec, PointMark } from '@opendata-ai/openchart-core';
import type { CanvasStub } from '../../scatter-canvas/__tests__/canvas-stub';

/**
 * Log each `globalAlpha` write into `stub.calls`, in order with the arcs, so a
 * frame can be read back per circle (the shared stub keeps property writes in a
 * separate list). `stub.restore()` drops this wrapper with the stub.
 */
export function logAlphaWrites(stub: CanvasStub) {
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

/**
 * A deterministic keyed scatter. `ids` selects which campuses exist, `shift`
 * moves every y so surviving points have somewhere to travel to. `sized` maps
 * a shifting field to radius, so points also grow and shrink.
 */
export function scatter(
  ids: number[],
  shift: number,
  opts: { maxMarks?: number; trendline?: boolean; sized?: boolean } = {},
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
    data: ids.map((i) => ({
      id: `p${i}`,
      x: i % 200,
      y: (i * 7 + shift) % 100,
      s: ((i * 13 + shift) % 40) + 1,
    })),
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
      key: { field: 'id', type: 'nominal' },
      ...(opts.sized ? { size: { field: 's', type: 'quantitative' as const } } : {}),
    },
  };
}

export const range = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => from + i);

/** 2019 -> 2025: 4,198 campuses become 4,341, with 100 closing and 243 opening. */
export const IDS_2019 = range(0, 4198);
export const IDS_2025 = range(100, 4441);

/** One circle of a paint: center, radius and the alpha it was painted at. */
export interface Circle {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

/**
 * The circles on screen after the last paint, split by the pass that closed
 * them. `fills` lists exit ghosts first, then live points; `rings` lists only
 * live points (ghosts are never ringed), in the layer's mark order. A ring's
 * alpha reads only the whole-mark alpha (never `fillOpacity`), so it is the
 * point's own visibility, and so is a ghost's fill alpha.
 *
 * Several repaints can land in one window, and each starts with a `clearRect`,
 * so slicing at the final one isolates the frame that is actually on screen.
 * Needs `logAlphaWrites` installed on the stub.
 */
export function lastCircles(stub: CanvasStub): { fills: Circle[]; rings: Circle[] } {
  let start = 0;
  for (let i = 0; i < stub.calls.length; i++) {
    if (stub.calls[i].method === 'clearRect') start = i;
  }
  const fills: Circle[] = [];
  const rings: Circle[] = [];
  let pending: Circle[] = [];
  let alpha = 1;
  for (const call of stub.calls.slice(start)) {
    if (call.method === 'globalAlpha') alpha = call.args[0] as number;
    else if (call.method === 'arc') {
      const [x, y, r] = call.args as number[];
      pending.push({ x, y, r, alpha });
    } else if (call.method === 'fill' || call.method === 'stroke') {
      // The alpha in force when the path closes is the one it is painted at.
      for (const c of pending) c.alpha = alpha;
      (call.method === 'fill' ? fills : rings).push(...pending);
      pending = [];
    }
  }
  return { fills, rings };
}

/** Keys of the point marks the chart currently lays out, in paint order. */
export function pointKeys(layout: { marks: readonly { type: string }[] }): string[] {
  return layout.marks.filter((m): m is PointMark => m.type === 'point').map((m) => m.key as string);
}

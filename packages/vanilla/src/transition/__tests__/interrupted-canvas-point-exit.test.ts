/**
 * An update that removes canvas points while an earlier update is still moving
 * or fading them in starts each exit ghost where, how big and how opaque the
 * canvas last drew that point. (SVG points: `interrupted-point-fade.test.ts`;
 * ordinary exits: `__tests__/canvas-transition.test.ts`.)
 */

import type { ChartSpec, PointMark } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createContainer } from '../../__test-fixtures__/dom';
import { pumpRaf, setupRafMock } from '../../__tests__/transition.test-support';
import { createChart } from '../../mount';
import { type CanvasStub, stubCanvas2D } from '../../scatter-canvas/__tests__/canvas-stub';
import {
  type Circle,
  IDS_2019,
  IDS_2025,
  lastCircles,
  logAlphaWrites,
  pointKeys,
  range,
  scatter,
} from './canvas-transition.test-support';

let stub: CanvasStub;

beforeEach(() => {
  stub = stubCanvas2D();
  logAlphaWrites(stub);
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
  vi.unstubAllGlobals();
});

// Thousands of points per mount; see `canvas-transition.test.ts`.
vi.setConfig({ testTimeout: 20_000 });

const sized = (ids: number[], shift: number): ChartSpec => scatter(ids, shift, { sized: true });

/** Survivors of 2019 -> 2025, moving and resizing when the next update removes them. */
const MOVING_OUT = range(100, 110).map((i) => `p${i}`);
/** Campuses opening in 2019 -> 2025 that the next update removes mid fade-in. */
const OPENING_OUT = range(4400, 4441).map((i) => `p${i}`);
const REMOVED = new Set([...MOVING_OUT, ...OPENING_OUT]);
const KEPT = range(110, 4400);

/**
 * Mount 2019, run 2019 -> 2025 to `atMs` on the rAF clock, and read the frame
 * on screen by key: every point at 470ms, only the 4,098 survivors at 300ms,
 * while the opening campuses are still invisible and culled.
 */
function runFirstUpdateTo(atMs: number) {
  const container = createContainer(600, 400);
  const chart = createChart(container, sized(IDS_2019, 0));
  // Destroyed even when a check below fails, so no transition outlives the test.
  onTestFinished(() => chart.destroy());
  expect(container.querySelector('canvas.oc-mark-canvas')).not.toBeNull();
  chart.update(sized(IDS_2025, 33));
  pumpRaf(0);
  pumpRaf(atMs);

  const keys = pointKeys(chart.layout);
  const { rings } = lastCircles(stub);
  const painted =
    rings.length === keys.length ? keys : keys.filter((key) => Number(key.slice(1)) < 4198);
  expect(rings).toHaveLength(painted.length);
  const drawn = new Map(painted.map((key, i) => [key, rings[i]]));

  // The movers are drawn partway, not where the first update lands them, so a
  // ghost built from that destination would jump.
  const firstTarget = new Map(
    chart.layout.marks
      .filter((m): m is PointMark => m.type === 'point')
      .map((m) => [m.key as string, m]),
  );
  for (const key of MOVING_OUT) {
    const at = drawn.get(key)!;
    const target = firstTarget.get(key)!;
    expect(at.alpha).toBe(1);
    expect(Math.abs(at.y - target.cy) + Math.abs(at.r - target.r)).toBeGreaterThan(0.5);
  }
  return { chart, keys, drawn };
}

/** Interrupt with the update that removes REMOVED, keeping its first frame. */
function interrupt(chart: ReturnType<typeof createChart>) {
  stub.calls.length = 0;
  const handle = chart.beginManualUpdate(sized(KEPT, 66));
  expect(handle).not.toBeNull();
  return handle!;
}

/** The exit ghosts of the last paint: the fills under the live points. */
function lastGhosts(): Circle[] {
  const { fills, rings } = lastCircles(stub);
  return fills.slice(0, fills.length - rings.length);
}

const place = ({ x, y, r }: Circle) => ({ x, y, r });

/** Every ghost held in place, faded by one shared share of the alpha it started at. */
function expectFadedInPlace(start: Circle[]) {
  const mid = lastGhosts();
  expect(mid.map(place)).toEqual(start.map(place));
  const shares = new Set(mid.map((g, i) => (g.alpha / start[i].alpha).toFixed(6)));
  expect(shares.size).toBe(1);
  const share = Number([...shares][0]);
  expect(share).toBeGreaterThan(0.01);
  expect(share).toBeLessThan(0.99);
}

/** The ghosts are gone and every kept point is drawn in full. */
function expectSettled() {
  const { fills, rings } = lastCircles(stub);
  expect(rings).toHaveLength(KEPT.length);
  expect(fills).toHaveLength(KEPT.length);
  expect(rings.every((c) => c.alpha === 1)).toBe(true);
}

describe('removing canvas points mid transition', () => {
  it('fades removed points out from where they were drawn, invisible ones staying unpainted', () => {
    const { chart, keys, drawn } = runFirstUpdateTo(300);
    expect(drawn.size).toBe(4098);
    const handle = interrupt(chart);

    // Only the movers were on screen, so only they ghost, exactly as drawn,
    // under the kept points, which keep their own frame.
    const start = MOVING_OUT.map((key) => drawn.get(key)!);
    expect(lastGhosts()).toEqual(start);
    const kept = keys.filter((key) => drawn.has(key) && !REMOVED.has(key));
    expect(lastCircles(stub).rings).toEqual(kept.map((key) => drawn.get(key)));

    stub.calls.length = 0;
    handle.step(60);
    expectFadedInPlace(start);

    stub.calls.length = 0;
    handle.step(5000);
    expectSettled();
  });

  it('fades a point removed mid fade-in out from the alpha it was drawn at', () => {
    const { chart, keys, drawn } = runFirstUpdateTo(470);
    expect(drawn.size).toBe(4341);
    const opening = new Set(OPENING_OUT.map((key) => drawn.get(key)!.alpha));
    expect(opening.size).toBe(1);
    const [partial] = opening;
    expect(partial).toBeGreaterThan(0.01);
    expect(partial).toBeLessThan(0.99);
    const handle = interrupt(chart);

    // Ghosts paint in the first update's mark order, as they were drawn.
    const start = keys.filter((key) => REMOVED.has(key)).map((key) => drawn.get(key)!);
    expect(start).toHaveLength(REMOVED.size);
    expect(lastGhosts()).toEqual(start);
    const kept = keys.filter((key) => !REMOVED.has(key));
    expect(lastCircles(stub).rings).toEqual(kept.map((key) => drawn.get(key)));

    stub.calls.length = 0;
    handle.step(60);
    expectFadedInPlace(start);

    stub.calls.length = 0;
    handle.step(5000);
    expectSettled();
  });
});

/**
 * The fixture stream the mock dashboards draw from: a seeded generator, so the
 * build and the browser start from the same readings, and the random walk and
 * formatting helpers the dashboards share.
 */
import type { DeltaTone, Random } from "./types";

/** A small seeded generator (mulberry32). Same seed, same sequence, in Node and the browser. */
export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A center-weighted step in [-1, 1], so a walk drifts instead of jumping. */
function centeredStep(random: Random): number {
  return (random() + random() + random()) / 1.5 - 1;
}

/**
 * The next reading of a random walk: the last value plus a step of about
 * `volatility`, pulled toward `drift` per step, kept within [min, max].
 */
export function walk(
  last: number,
  random: Random,
  { volatility, drift = 0, min = 0, max = Number.POSITIVE_INFINITY }: WalkOptions,
): number {
  const next = last + drift + centeredStep(random) * volatility;
  return Math.min(Math.max(next, min), max);
}

export type WalkOptions = { volatility: number; drift?: number; min?: number; max?: number };

/** `count` readings of a walk from `start`. */
export function walkSeries(
  start: number,
  count: number,
  random: Random,
  options: WalkOptions,
): number[] {
  const values = [start];
  while (values.length < count) values.push(walk(values.at(-1) ?? start, random, options));
  return values;
}

/** The window moved on by one reading: the oldest drops off and `next` joins the end. */
export const slide = <T>(values: readonly T[], next: T): T[] => [...values.slice(1), next];

/** Rows for a sparkline spec: one `{ t, value }` per reading. */
export const sparkRows = (values: readonly number[]) =>
  values.map((value, t) => ({ t, value: Math.round(value * 100) / 100 }));

/**
 * The change from `from` to `to` as a delta chip: a signed percentage, and a
 * tone that says whether that direction is good news (`higherIsBetter`).
 */
export function percentDelta(
  from: number,
  to: number,
  higherIsBetter: boolean,
): { text: string; tone: DeltaTone } {
  const change = from === 0 ? 0 : ((to - from) / from) * 100;
  const rounded = Math.round(change * 10) / 10;
  if (rounded === 0) return { text: "0.0%", tone: "flat" };
  const sign = rounded > 0 ? "+" : "−";
  const good = rounded > 0 === higherIsBetter;
  return { text: `${sign}${Math.abs(rounded).toFixed(1)}%`, tone: good ? "good" : "bad" };
}

/** An ISO date `days` after `start` (YYYY-MM-DD). */
export function addDays(start: string, days: number): string {
  const date = new Date(`${start}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** An ISO timestamp `seconds` after `start`. */
export function addSeconds(start: string, seconds: number): string {
  return new Date(Date.parse(start) + seconds * 1000).toISOString().replace(".000Z", "Z");
}

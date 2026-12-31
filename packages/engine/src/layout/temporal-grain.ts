/** Finds the calendar period a temporal field moves in, and keeps ticks on that period. */
import type { ScaleTime } from 'd3-scale';
import { timeMonth, timeYear, utcMonth, utcYear } from 'd3-time';
import { temporalDate } from './temporal-interval';

/** A calendar period every observation of a field can start on. */
export type TemporalGrain = 'year' | 'quarter' | 'month';

/**
 * The coarsest period that every valid observation starts, or undefined when any falls inside one.
 *
 * @param zone - Where midnight is read: `utc` for date-only fields, `time` for local time.
 */
export function inferTemporalGrain(
  values: Iterable<unknown>,
  zone: 'utc' | 'time',
): TemporalGrain | undefined {
  const month = zone === 'utc' ? utcMonth : timeMonth;
  let grain: TemporalGrain | undefined;
  for (const value of values) {
    if (value == null) continue;
    const date = temporalDate(value);
    if (!Number.isFinite(+date)) continue;
    if (+month.floor(date) !== +date) return undefined;
    const index = zone === 'utc' ? date.getUTCMonth() : date.getMonth();
    grain ??= 'year';
    if (index % 3 !== 0) grain = 'month';
    else if (index !== 0 && grain === 'year') grain = 'quarter';
  }
  return grain;
}

/** The finest of several grains, or undefined when any of them has none. */
export function sharedGrain(
  grains: readonly (TemporalGrain | undefined)[],
): TemporalGrain | undefined {
  if (!grains.length || grains.includes(undefined)) return undefined;
  if (grains.includes('month')) return 'month';
  return grains.includes('quarter') ? 'quarter' : 'year';
}

/**
 * The given ticks when they already sit on the grain, else the scale's own ticks at the grain.
 * Falls back to the given ticks when the domain holds fewer than two period starts.
 */
export function alignTicksToGrain(
  scale: ScaleTime<number, number>,
  zone: 'utc' | 'time',
  grain: TemporalGrain,
  raw: Date[],
): Date[] {
  const month = zone === 'utc' ? utcMonth : timeMonth;
  const year = zone === 'utc' ? utcYear : timeYear;
  const interval = grain === 'year' ? year : grain === 'quarter' ? month.every(3)! : month;
  if (raw.every((date) => +interval.floor(date) === +date)) return raw;
  const aligned = scale.ticks(interval);
  return aligned.length >= 2 ? aligned : raw;
}

/** Finds the calendar period a temporal field moves in, and keeps ticks on that period. */
import type { ScaleTime } from 'd3-scale';

/** A calendar period every observation of a field can start on. */
export type TemporalGrain = 'year' | 'quarter' | 'month';

/**
 * The coarsest period that every valid observation starts, or undefined when any falls inside one.
 *
 * @param zone - Where midnight is read: `utc` for date-only fields, `time` for local time.
 */
export function inferTemporalGrain(
  _values: Iterable<unknown>,
  _zone: 'utc' | 'time',
): TemporalGrain | undefined {
  return undefined;
}

/** The finest of several grains, or undefined when any of them has none. */
export function sharedGrain(
  _grains: readonly (TemporalGrain | undefined)[],
): TemporalGrain | undefined {
  return undefined;
}

/**
 * The given ticks when they already sit on the grain, else the scale's own ticks at the grain.
 * Falls back to the given ticks when the domain holds fewer than two period starts.
 */
export function alignTicksToGrain(
  _scale: ScaleTime<number, number>,
  _zone: 'utc' | 'time',
  _grain: TemporalGrain,
  raw: Date[],
): Date[] {
  return raw;
}

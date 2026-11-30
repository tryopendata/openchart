import type { ScaleType, TimeTickStep } from '@opendata-ai/openchart-core';
import {
  timeDay,
  timeHour,
  timeMinute,
  timeMonth,
  timeWeek,
  timeYear,
  utcDay,
  utcHour,
  utcMinute,
  utcMonth,
  utcWeek,
  utcYear,
} from 'd3-time';
import type { D3ContinuousScale as ContinuousScale } from '../scales';

/**
 * Generate authored numeric or calendar tick intervals. Return null above 100
 * ticks so callers retain automatic density; numeric ticks discard float noise.
 */
export function stepTicks(
  scale: ContinuousScale,
  step: number | TimeTickStep,
  scaleType: ScaleType,
): unknown[] | null {
  const domain = scale.domain();
  const d0 = Number(domain[0]);
  const d1 = Number(domain[domain.length - 1]);
  if (!Number.isFinite(d0) || !Number.isFinite(d1)) return null;
  if (typeof step === 'number') {
    if (!Number.isFinite(step) || step <= 0) return null;
    const start = Math.ceil(d0 / step - 1e-9) * step;
    const count = Math.floor((d1 + step * 1e-9 - start) / step) + 1;
    if (!Number.isFinite(start) || count > 100) return null;
    return Array.from({ length: Math.max(0, count) }, (_, k) =>
      Number((start + k * step).toPrecision(12)),
    );
  }
  const utc = scaleType === 'utc';
  const intervals = {
    year: utc ? utcYear : timeYear,
    quarter: utc ? utcMonth : timeMonth,
    month: utc ? utcMonth : timeMonth,
    week: utc ? utcWeek : timeWeek,
    day: utc ? utcDay : timeDay,
    hour: utc ? utcHour : timeHour,
    minute: utc ? utcMinute : timeMinute,
  };
  const interval = intervals[step.interval]?.every(
    (step.step ?? 1) * (step.interval === 'quarter' ? 3 : 1),
  );
  if (!interval) return null;
  // Walk only to the cap: scale.ticks(interval) could allocate millions of dates.
  const values: Date[] = [];
  for (let date = interval.ceil(new Date(d0)); +date <= d1; date = interval.offset(date, 1)) {
    values.push(date);
    if (values.length > 100) return null;
  }
  return values;
}

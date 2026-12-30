import { buildD3Formatter, type NumberFormatter } from '@opendata-ai/openchart-core';

/** A shared label precision never exceeds the ordinary two-decimal default. */
const MAX_UNIFORM_DECIMALS = 2;

/**
 * Decimal places a value actually carries, ignoring float dust.
 *
 * After summing values, 24.6 + 9.8 lands on
 * 34.400000000000006. Rounding to the cap first collapses the dust; anything
 * finer than the cap is not shown anyway.
 */
function decimalPlaces(value: number): number {
  const rounded = Number(value.toFixed(MAX_UNIFORM_DECIMALS));
  if (Number.isInteger(rounded)) return 0;
  const text = String(rounded);
  const dot = text.indexOf('.');
  return dot === -1 ? 0 : text.length - dot - 1;
}

/**
 * Use the fewest decimal places that keep a set of values aligned. Keep the
 * usual formatting for compact numbers and for values that would round to zero.
 */
export function uniformValueFormatter(
  values: readonly number[],
  fallback: NumberFormatter,
  locale: string,
): NumberFormatter {
  if (values.length === 0) return fallback;
  let decimals = 0;
  for (const value of values) {
    const magnitude = Math.abs(value);
    if (magnitude >= 1000 || (magnitude > 0 && magnitude < 0.005)) return fallback;
    if (decimals < MAX_UNIFORM_DECIMALS) decimals = Math.max(decimals, decimalPlaces(value));
  }
  return buildD3Formatter(`,.${decimals}f`, locale) ?? fallback;
}

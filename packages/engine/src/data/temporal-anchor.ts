/**
 * Smallest number read as epoch ms rather than a year. Below it a number keeps
 * the meaning `new Date(String(n))` gives it (`2024` is the year 2024), the rule
 * the scales use for data. Epoch 9999 ms is ten seconds into 1970, so the two
 * readings never meet on a real axis.
 */
const MIN_EPOCH_MS = 10_000;

/**
 * Parse an explicit temporal tick or annotation anchor. Specs write date strings, but earlier
 * versions of the editing API wrote epoch-ms numbers, and specs saved from
 * those edits still need to place their annotations.
 */
export function parseTemporalAnchor(value: string | number): Date {
  if (typeof value === 'number' && Math.abs(value) >= MIN_EPOCH_MS) return new Date(value);
  return new Date(String(value));
}

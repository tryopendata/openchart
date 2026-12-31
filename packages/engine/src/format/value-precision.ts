/** Picks the decimals a set of values shares, so one field never mixes "12.50" and "15". */

/**
 * Fewest decimals, 0 to 2, that show every value at two-decimal precision. Values of 1,000 or more
 * and nonzero values under 0.005 have their own formatting and don't count. Undefined when no
 * value counts.
 */
export function sharedFractionDigits(values: Iterable<unknown>): number | undefined {
  let digits: number | undefined;
  for (const raw of values) {
    const value = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
    const magnitude = Math.abs(value);
    if (!Number.isFinite(value) || magnitude >= 1000 || (magnitude > 0 && magnitude < 0.005)) {
      continue;
    }
    digits ??= 0;
    if (Number.isInteger(value)) continue;
    // Match d3's fixed-point rounding before discarding trailing zeroes.
    const rounded = value.toFixed(2);
    if (!rounded.endsWith('0')) return 2;
    if (!rounded.endsWith('.00')) digits = 1;
  }
  return digits;
}

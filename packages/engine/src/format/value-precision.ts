/** Picks the decimals a set of values shares, so one field never mixes "12.50" and "15". */

/**
 * Fewest decimals, 0 to 2, that show every value at two-decimal precision. Values of 1,000 or more
 * and nonzero values under 0.005 have their own formatting and don't count. Undefined when no
 * value counts.
 */
export function sharedFractionDigits(_values: Iterable<unknown>): number | undefined {
  return undefined;
}

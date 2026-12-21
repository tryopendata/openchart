/**
 * Data filter for clipped scale domains.
 *
 * When an x or y encoding declares `scale.clip: true`, rows whose field value
 * falls outside the declared domain are dropped before scales and marks are
 * computed. Pure and side-effect free.
 *
 * Continuous domains bound a range. Discrete domains list its members.
 * - Numeric `[lo, hi]`: a RANGE. Rows are kept when `lo <= value <= hi`.
 * - Temporal bounds and observations are compared as instants.
 * - Categorical `string[]`: a MEMBERSHIP SET. Rows are kept when the value is
 *   listed. A categorical domain enumerates its categories rather than bounding
 *   them, so range comparison would be meaningless (and lexicographic on years
 *   would only work by accident).
 */

import type { DataRow, Encoding } from '@opendata-ai/openchart-core';

/**
 * Return a new data array with rows outside any clipped scale domain removed.
 *
 * Only inspects the `x` and `y` channels. Channels without `scale.clip` (or
 * without a `scale.domain` to clip to) are passed through unchanged.
 */
export function filterClippedDomains(data: DataRow[], encoding: Encoding): DataRow[] {
  let result = data;
  for (const channel of ['x', 'y'] as const) {
    const enc = encoding[channel];
    if (!enc?.scale?.clip || !enc.scale.domain) continue;
    const domain = enc.scale.domain;
    const field = enc.field;
    if (!Array.isArray(domain)) continue;

    if (enc.type === 'temporal' && domain.length === 2) {
      const [start, end] = domain.map((bound) => new Date(bound).getTime());
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      result = result.filter((row) => {
        const value = row[field];
        const time = value instanceof Date ? value.getTime() : Date.parse(String(value));
        return time >= lo && time <= hi;
      });
    } else if (domain.length === 2 && typeof domain[0] === 'number') {
      const [lo, hi] = domain as [number, number];
      result = result.filter((row) => {
        const v = Number(row[field]);
        return Number.isFinite(v) && v >= lo && v <= hi;
      });
    } else if (typeof domain[0] === 'string') {
      // Compare as strings: a categorical domain is authored as string[], but
      // the underlying row value may be a number (e.g. a year column), so
      // `domain.includes(row[field])` would miss on a type mismatch.
      const allowed = new Set(domain as string[]);
      result = result.filter((row) => allowed.has(String(row[field])));
    }
  }
  return result;
}

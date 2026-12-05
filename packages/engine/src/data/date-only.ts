import type { DataRow } from '@opendata-ai/openchart-core';

/** ISO date forms JavaScript parses as UTC midnight: YYYY, YYYY-MM, YYYY-MM-DD. */
const DATE_ONLY_ISO = /^\d{4}(-\d{2}(-\d{2})?)?$/;

/**
 * Whether every usable value of a field is date-only ISO text. Those parse as
 * UTC midnight, so the axis and timeUnit grouping both work in UTC: local time
 * would shift them by the host's offset. Values that can't be placed in time
 * (null, blank, unparseable text) don't count either way.
 */
export function isDateOnlyField(data: DataRow[], field: string): boolean {
  let any = false;
  for (const row of data) {
    const value = row[field];
    if (value == null) continue;
    if (typeof value === 'string') {
      if (value.trim() === '' || Number.isNaN(Date.parse(value))) continue;
      if (!DATE_ONLY_ISO.test(value)) return false;
      any = true;
    } else {
      return false;
    }
  }
  return any;
}

/**
 * ARIA label generation for individual marks.
 *
 * Produces per-mark labels for screen reader navigation, enabling
 * users to explore data points individually.
 */

import { defaultNumberFormatter, formatDate } from '../locale/format';
import { getNumberLocale, localeTag } from '../locale/format-locale';
import type { Mark } from '../types/layout';

/**
 * Generate ARIA labels for a set of marks.
 *
 * Returns a Map keyed by a mark identifier (index-based) with
 * descriptive labels like "Data point: US GDP 42 in 2020-01".
 *
 * @param marks - Array of mark objects from the compiled chart layout.
 * @param locale - Localizes only numbers and dates; words stay English.
 */
export function generateAriaLabels(marks: Mark[], locale?: string): Map<string, string> {
  const localized = localeTag(locale) !== 'en-US';
  const numberFormatter = localized ? defaultNumberFormatter({ locale }) : ariaNumberFormatter;
  const countFormatter = getNumberLocale(locale).format('d');
  const labels = new Map<string, string>();

  for (let i = 0; i < marks.length; i++) {
    const mark = marks[i];
    const key = `mark-${i}`;

    switch (mark.type) {
      case 'line': {
        const series = mark.seriesKey ?? 'Series';
        const pointCount = mark.points.length;
        labels.set(
          key,
          `Line series: ${series} with ${countFormatter(pointCount)} point${pointCount === 1 ? '' : 's'}`,
        );
        break;
      }

      case 'area': {
        const series = mark.seriesKey ?? 'Area';
        labels.set(key, `Area series: ${series}`);
        break;
      }

      case 'rect': {
        const dataEntries = Object.entries(mark.data).filter(([k]) => !k.startsWith('_'));
        const description = dataEntries
          .map(
            ([k, v]) => `${k}: ${formatValue(v, numberFormatter, localized ? locale : undefined)}`,
          )
          .join(', ');
        labels.set(key, `Data point: ${description}`);
        break;
      }

      case 'arc': {
        const dataEntries = Object.entries(mark.data).filter(([k]) => !k.startsWith('_'));
        const description = dataEntries
          .map(
            ([k, v]) => `${k}: ${formatValue(v, numberFormatter, localized ? locale : undefined)}`,
          )
          .join(', ');
        labels.set(key, `Slice: ${description}`);
        break;
      }

      case 'point': {
        const dataEntries = Object.entries(mark.data).filter(([k]) => !k.startsWith('_'));
        const description = dataEntries
          .map(
            ([k, v]) => `${k}: ${formatValue(v, numberFormatter, localized ? locale : undefined)}`,
          )
          .join(', ');
        labels.set(key, `Data point: ${description}`);
        break;
      }
    }
  }

  return labels;
}

const ariaNumberFormatter = /* @__PURE__ */ defaultNumberFormatter();

function formatValue(
  value: unknown,
  numberFormatter: (value: number) => string,
  locale?: string,
): string {
  if (value == null) return 'N/A';
  if (value instanceof Date)
    return locale ? formatDate(value, locale, 'day') : value.toISOString().slice(0, 10);
  if (typeof value === 'number') {
    return numberFormatter(value);
  }
  return String(value);
}

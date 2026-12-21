/**
 * Automatic alt text generation for chart accessibility.
 *
 * Produces human-readable descriptions of chart content for screen readers
 * and a tabular fallback for data access.
 */

import { LOCALE_DEFINITIONS } from '../locale/definitions';
import { type DateGranularity, formatDate, inferGranularity } from '../locale/format';
import { getNumberLocale, localeTag } from '../locale/format-locale';
import type { ChartSpec, DataRow } from '../types/spec';
import { MARK_DISPLAY_NAMES, resolveMarkDef, resolveMarkType } from '../types/spec';

// ---------------------------------------------------------------------------
// Alt text generation
// ---------------------------------------------------------------------------

/**
 * Generate alt text describing a chart's content.
 *
 * Produces a description like:
 * "Line chart showing GDP Growth Rate from 2020 to 2024 with 2 series (US, UK)"
 *
 * @param spec - The chart spec.
 * @param data - The data array.
 * @param locale - Localizes only numbers and dates; words stay English.
 */
export function generateAltText(spec: ChartSpec, data: DataRow[], locale?: string): string {
  const number = getNumberLocale(locale).format('d');
  /** A localized count and its English noun, singular only for exactly one. */
  const counted = (n: number, noun: string) => `${number(n)} ${noun}${n === 1 ? '' : 's'}`;
  const markType = resolveMarkType(spec.mark);
  const markDef = resolveMarkDef(spec.mark);
  let chartName = MARK_DISPLAY_NAMES[markType] ?? `${markType} chart`;

  // Special case: donut detection
  if (markDef.type === 'arc' && markDef.innerRadius && markDef.innerRadius > 0) {
    chartName = 'Donut chart';
  }

  // Special case: histogram detection. A binned bar reaches here already
  // desugared to `bar`, so without this a distribution announces itself as
  // "Bar chart" and the reader loses what the chart is actually showing.
  // Matches the renderer's own dispatch condition, quantitative y included:
  // a nominal-y bar with x2 is a floating range bar, not a histogram.
  const isBinnedBar =
    markType === 'bar' &&
    !!spec.encoding.x2 &&
    spec.encoding.x?.type === 'quantitative' &&
    spec.encoding.y?.type === 'quantitative';
  if (isBinnedBar) {
    chartName = 'Histogram';
  }

  const parts: string[] = [chartName];

  // Add title context if present
  const title = spec.chrome?.title;
  if (title) {
    const titleText = typeof title === 'string' ? title : title.text;
    parts.push(`showing ${titleText}`);
  }

  // Waffle: name the unit framing. Per-category "x of N units" phrasing
  // lives on the mark aria labels; the chart-level text carries the total,
  // in the whole cells the grid draws (1.4 units is one cell).
  if (markDef.type === 'waffle') {
    parts.push(`dividing ${counted(Math.max(1, Math.round(markDef.units ?? 100)), 'unit')}`);
  }

  // Parliament: name the total seat count and the majority threshold, the two
  // numbers a reader most wants. Per-party seat counts live on the seat marks'
  // aria labels; this carries the overall framing.
  if (markType === 'parliament') {
    const valueField = spec.encoding.theta?.field ?? spec.encoding.y?.field;
    if (valueField) {
      // Whole seats per row, as the hemicycle draws them: two 0.6-seat rows
      // are two seats, two 0.4-seat rows are none.
      const totalSeats = data.reduce((sum, d) => {
        const v = Number(d[valueField]);
        return sum + (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
      }, 0);
      if (totalSeats > 0) {
        const majority = Math.floor(totalSeats / 2) + 1;
        parts.push(
          `with ${counted(totalSeats, 'seat')}, ${number(majority)} needed for a majority`,
        );
      }
    }
  }

  // Beeswarm: name the distribution fields (value axis + optional lane).
  // Skips the generic x-axis description below, which would either say
  // nothing (quantitative value axis) or repeat the lane count.
  if (markType === 'beeswarm') {
    const xIsValue = spec.encoding.x?.type === 'quantitative';
    const valueField = xIsValue ? spec.encoding.x?.field : spec.encoding.y?.field;
    const laneField = xIsValue ? spec.encoding.y?.field : spec.encoding.x?.field;
    if (valueField) {
      parts.push(
        `plotting the distribution of ${valueField}${laneField ? ` by ${laneField}` : ''}`,
      );
    }
  }

  // Histogram: name the field whose distribution is being shown. The x field
  // at this point is the bin-start output, so read the channel title the bin
  // sugar stamped with the original field name.
  if (isBinnedBar) {
    const sourceField = spec.encoding.x?.title ?? spec.encoding.x?.field;
    if (sourceField) {
      parts.push(`showing the distribution of ${sourceField}`);
    }
  }

  // Describe the data range
  if (spec.encoding.x && markType !== 'beeswarm' && data.length > 0) {
    const field = spec.encoding.x.field;
    const values = data.map((d) => d[field]).filter((v) => v != null);

    if (values.length > 0) {
      if (spec.encoding.x.type === 'temporal') {
        const dates = values.map((v) => (v instanceof Date ? v : new Date(String(v))));
        const validDates = dates.filter((d) => !Number.isNaN(d.getTime()));
        if (validDates.length >= 2) {
          validDates.sort((a, b) => a.getTime() - b.getTime());
          const first = validDates[0].getUTCFullYear();
          const last = validDates[validDates.length - 1].getUTCFullYear();
          if (first !== last) {
            parts.push(`from ${first} to ${last}`);
          }
        }
      } else if (spec.encoding.x.type === 'nominal' || spec.encoding.x.type === 'ordinal') {
        const count = new Set(values.map(String)).size;
        parts.push(`across ${number(count)} categor${count === 1 ? 'y' : 'ies'}`);
      }
    }
  }

  // Describe series if color encoding is present
  if (spec.encoding.color && 'field' in spec.encoding.color && data.length > 0) {
    const colorField = spec.encoding.color.field;
    const uniqueSeries = [...new Set(data.map((d) => String(d[colorField])).filter(Boolean))];
    if (uniqueSeries.length > 0) {
      parts.push(`with ${number(uniqueSeries.length)} series (${uniqueSeries.join(', ')})`);
    }
  }

  // Add data point count
  parts.push(`(${counted(data.length, 'data point')})`);

  return parts.join(' ');
}

// ---------------------------------------------------------------------------
// Data table fallback
// ---------------------------------------------------------------------------

/**
 * Maximum number of data rows in the screen-reader table. A 50k-point scatter
 * would otherwise put 50k hidden rows in the DOM.
 */
export const MAX_SR_TABLE_ROWS = 1000;

/**
 * Generate a tabular data fallback for screen readers.
 *
 * Returns a 2D array where the first row is headers and subsequent
 * rows are data values. Only includes fields referenced in the encoding.
 *
 * Data rows are capped at MAX_SR_TABLE_ROWS (the header row does not count
 * against the cap). SCOPE: this caps the chart compile path only. Graph,
 * sankey, tilemap and map build their `dataTableFallback` independently and
 * stay uncapped.
 *
 * @param spec - The chart spec.
 * @param data - The data array.
 * @param locale - Localizes only numbers and dates; words stay English.
 */
export function generateDataTable(spec: ChartSpec, data: DataRow[], locale?: string): unknown[][] {
  const tag = localeTag(locale);
  const localized = tag !== 'en-US';
  const symbols = LOCALE_DEFINITIONS[tag].number;
  // Collect fields from encoding
  const fields: string[] = [];
  const encoding = spec.encoding;

  if (encoding.x) fields.push(encoding.x.field);
  if (encoding.y) fields.push(encoding.y.field);
  if (encoding.color && 'field' in encoding.color) fields.push(encoding.color.field);
  if (encoding.size && 'field' in encoding.size) fields.push(encoding.size.field);

  // Deduplicate
  const uniqueFields = [...new Set(fields)];

  if (uniqueFields.length === 0) return [];

  // Header row
  const titles = new Map<string, string>();
  for (const channel of [encoding.x, encoding.y, encoding.color, encoding.size]) {
    if (channel && 'field' in channel && channel.title && !titles.has(channel.field))
      titles.set(channel.field, channel.title);
  }
  const headers = uniqueFields.map((field) => titles.get(field) ?? field);

  const granularities = new Map<string, DateGranularity>();
  if (localized) {
    const precision: DateGranularity[] = [
      'year',
      'quarter',
      'month',
      'week',
      'day',
      'hour',
      'minute',
    ];
    for (const field of uniqueFields) {
      const temporal = [encoding.x, encoding.y, encoding.color, encoding.size].some(
        (channel) =>
          channel && 'field' in channel && channel.field === field && channel.type === 'temporal',
      );
      for (const row of data) {
        const value = row[field];
        if (value == null || (!temporal && !(value instanceof Date))) continue;
        const date = value instanceof Date ? value : new Date(String(value));
        if (Number.isNaN(date.getTime())) continue;
        const granularity = inferGranularity(date);
        const current = granularities.get(field);
        if (!current || precision.indexOf(granularity) > precision.indexOf(current))
          granularities.set(field, granularity);
      }
    }
  }

  // Data rows
  const rows = data.slice(0, MAX_SR_TABLE_ROWS).map((row) =>
    uniqueFields.map((field) => {
      const value = row[field];
      if (!localized || value == null) return value ?? '';
      const granularity = granularities.get(field);
      if (granularity) {
        const date = value instanceof Date ? value : new Date(String(value));
        return Number.isNaN(date.getTime()) ? String(value) : formatDate(date, tag, granularity);
      }
      return typeof value === 'number'
        ? String(value)
            .replace('.', symbols.decimal)
            .replace(/^-/, symbols.minus ?? '−')
        : value;
    }),
  );

  return [headers, ...rows];
}

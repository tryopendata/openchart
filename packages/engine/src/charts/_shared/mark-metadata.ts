import type { DataRow, Encoding, Mark } from '@opendata-ai/openchart-core';
import { buildTemporalFormatter, formatDate } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../../compiler/types';
import { resolveFieldFormatter } from '../../format/field-format';
import { seriesField } from '../../legend/suppression';

const RESERVED_SUFFIXES = new Set([
  'mark',
  'mark-id',
  'series',
  'key',
  'theme',
  'display',
  'animation-index',
  'row-index',
  'navigation-key',
  'note-marker-index',
  'note-spec-index',
]);

export function identityForRows(encoding: Encoding, rows: DataRow[]): Record<string, string> {
  const identity: Record<string, string> = {};
  const fields = new Set<string>();
  for (const name of ['x', 'y', 'color', 'detail', 'key'] as const) {
    const channel = encoding[name];
    if (!channel || !('field' in channel)) continue;
    if ((name === 'x' || name === 'y') && channel.type === 'quantitative') continue;
    fields.add(channel.field);
  }
  for (const field of fields) {
    const value = rows[0]?.[field];
    // A series path only claims identity fields shared by all its observations.
    if (
      value == null ||
      !rows.every((row) => row[field] != null && String(row[field]) === String(value))
    )
      continue;
    let suffix = field.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (RESERVED_SUFFIXES.has(suffix)) suffix = `field-${suffix}`;
    identity[suffix] = String(value);
  }
  return identity;
}

export function descriptionForRows(
  encoding: Encoding,
  rows: DataRow[],
  warnings: string[],
  series?: string,
  locale?: string,
): string | undefined {
  const channel = encoding.description;
  if (!channel) return undefined;
  if ('value' in channel) return channel.value;
  const value = rows[0]?.[channel.field];
  if (!rows.every((row) => Object.is(row[channel.field], value))) {
    warnings.push(
      `[openchart] encoding.description has mixed values in series "${series ?? 'series'}"; no series description was emitted.`,
    );
    return undefined;
  }
  if (value == null) return undefined;
  if (channel.type === 'temporal' || value instanceof Date) {
    const format = buildTemporalFormatter(channel.format, locale);
    return format
      ? format(value as Date | string | number)
      : formatDate(value as Date | string | number, locale);
  }
  if (typeof value === 'number')
    return resolveFieldFormatter({
      locale,
      channelFormat: channel.format,
      values: rows.map((row) => row[channel.field]),
    })(value);
  return String(value);
}

/** Attach each mark's series and row provenance after geometry computation, before tooltips and a11y.
 * authoredDescription is distinct from aria.description and from generated labels.
 */
export function attachMarkMetadata(
  marks: Mark[],
  spec: NormalizedChartSpec,
  warnings: string[],
  locale?: string,
): void {
  const encoding = spec.encoding as Encoding;
  const sourceMarkType = spec.sourceMarkType ?? spec.markType;
  const series = seriesField(spec);
  const sourceRows = new Set(spec.data);
  for (const mark of marks) {
    // Lines and shared labels the chart adds, such as a majority line, have no row or field.
    if (
      series &&
      mark.seriesKey === undefined &&
      !Array.isArray(mark.data) &&
      (series in mark.data || sourceRows.has(mark.data))
    ) {
      // Rows with a blank category form a series of their own, named '' as in the legend and scales.
      mark.seriesKey = String(mark.data[series] ?? '');
    }
    if (mark.aria.decorative) continue;
    const rows: DataRow[] = mark.type === 'line' || mark.type === 'area' ? mark.data : [mark.data];
    if (!rows.length) continue;
    const description = descriptionForRows(encoding, rows, warnings, mark.seriesKey, locale);
    if (description !== undefined) {
      mark.authoredDescription = description;
      mark.aria = { ...mark.aria, label: description };
    }
    // Dumbbell heads and lollipop stems stay keyboard-navigable, so they keep
    // the accessible label, but data-mark provenance belongs to the primary shape.
    if (
      (sourceMarkType === 'range' && mark.type === 'point') ||
      ((sourceMarkType === 'lollipop' || sourceMarkType === 'circle') && mark.type === 'rect')
    )
      continue;
    mark.markType =
      (sourceMarkType === 'line' || sourceMarkType === 'area') && mark.type === 'point'
        ? 'point'
        : sourceMarkType;
    mark.identity = identityForRows(encoding, rows);
  }
}

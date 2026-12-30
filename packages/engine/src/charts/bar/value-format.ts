import type { DataRow, NumberFormatter } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../../compiler/types';
import { finiteNumber } from '../../data/finite-number';
import { resolveFieldFormatter } from '../../format/field-format';
import { uniformValueFormatter } from '../../format/uniform-value';
import { groupByField } from '../utils';

export type BarValueFormatter = (value: number, row: DataRow) => string;

/** Measure and draw with the same precision, before thinning or highlighting labels. */
export function barValueFormatter(
  spec: NormalizedChartSpec,
  axis: 'x' | 'y',
  locale: string,
): BarValueFormatter {
  const channel = spec.encoding[axis];
  const field = channel?.field;
  const values = field ? spec.data.map((row) => row[field]) : [];
  const fallback = resolveFieldFormatter({
    locale,
    surfaceFormat: spec.labels.format,
    channelFormat: channel?.format,
    values,
  });
  if (!field || spec.labels.format || channel?.format) return fallback;

  // A quantitative color is a gradient within one series. Only discrete
  // colors split the bars into independently formatted series.
  const color = spec.encoding.color;
  const series =
    color && 'field' in color && color.type !== 'quantitative' ? color.field : undefined;
  const format = (rows: DataRow[]) => {
    const numbers = rows
      .map((row) => finiteNumber(row[field]))
      .filter((value) => value !== undefined);
    return uniformValueFormatter(numbers, fallback, locale);
  };
  if (!series) return format(spec.data);
  const formats = new Map<string, NumberFormatter>();
  for (const [key, rows] of groupByField(spec.data, series)) {
    formats.set(key, format(rows));
  }
  return (value, row) => (formats.get(String(row[series] ?? '__default__')) ?? fallback)(value);
}

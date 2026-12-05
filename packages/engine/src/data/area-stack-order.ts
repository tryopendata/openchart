import type { DataRow, OrderEncoding } from '@opendata-ai/openchart-core';
import { finiteNumber } from './finite-number';

export type SeriesOrder = (firstSeen: string[]) => string[];
export type AreaStackOrder = { fn: SeriesOrder; key: string };

/** Resolve the series order for a stacked area. Returns undefined when nothing reorders. */
export function resolveAreaStackOrder(
  encoding: {
    order?: OrderEncoding;
    color?: unknown;
    x?: { field?: string; type?: string };
    y?: { stack?: unknown };
  },
  highlight: string[] | undefined,
  rows: DataRow[],
): AreaStackOrder | undefined {
  const { color, order, x } = encoding;
  const stack = encoding.y?.stack;
  if (!color || typeof color !== 'object' || !('field' in color) || typeof color.field !== 'string')
    return undefined;
  const colorField = color.field;

  if (!order?.field) {
    if (!highlight?.length || stack === 'center') return undefined;
    const selected = new Set(highlight);
    return {
      key: JSON.stringify(['highlight', [...selected].sort(), stack]),
      fn: (firstSeen) => {
        const inDataOrder = [...new Set(rows.map((row) => String(row[colorField])))];
        const promoted = inDataOrder.filter((series) => selected.has(series));
        return promoted.length
          ? [...promoted, ...inDataOrder.filter((series) => !selected.has(series))]
          : firstSeen;
      },
    };
  }

  const { field, type, sort } = order;
  const direction = sort === 'descending' ? -1 : 1;
  return {
    key: JSON.stringify(['order', field, sort, type, stack]),
    fn: () => {
      // Map iteration preserves each series' first occurrence; a later row at
      // the same x wins, as it does when the stack pivots multiple observations.
      const lastRows = new Map<string, { row: DataRow; x: number | undefined }>();
      for (const row of rows) {
        const series = String(row[colorField]);
        const rawX = x?.field === undefined ? undefined : row[x.field];
        const position =
          x?.type === 'temporal'
            ? timestamp(rawX)
            : x?.type === 'quantitative'
              ? finiteNumber(rawX)
              : undefined;
        const previous = lastRows.get(series);
        if (previous?.x !== undefined && (position === undefined || position < previous.x))
          continue;
        lastRows.set(series, { row, x: position });
      }

      const values = [...lastRows].map(([series, { row }]) => ({
        series,
        value: field === colorField ? series : orderValue(row[field], type),
      }));
      const ranked = values
        .filter(
          (entry): entry is { series: string; value: string | number } => entry.value !== undefined,
        )
        .sort((a, b) => direction * compareOrderValues(a.value, b.value));
      // Missing values keep their first-seen slots without blocking the sort.
      let next = 0;
      return values.map(({ series, value }) =>
        value === undefined ? series : ranked[next++].series,
      );
    },
  };
}

function timestamp(value: unknown): number | undefined {
  const time =
    value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : undefined;
}

function orderValue(value: unknown, type: OrderEncoding['type']): string | number | undefined {
  if (type === 'quantitative') return finiteNumber(value);
  if (type === 'temporal') return timestamp(value);
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return type ? String(value) : value;
  return undefined;
}

function compareOrderValues(a: string | number, b: string | number): number {
  if (typeof a === 'number') return typeof b === 'number' ? a - b : -1;
  return typeof b === 'number' ? 1 : a.localeCompare(b);
}

/** Read the authored color channel's highlight values. */
export function highlightOf(color: unknown): string[] | undefined {
  if (!color || typeof color !== 'object' || !('highlight' in color)) return undefined;
  const highlight = color.highlight;
  if (typeof highlight === 'string') return [highlight];
  if (Array.isArray(highlight) && highlight.every((value) => typeof value === 'string'))
    return highlight;
  return undefined;
}

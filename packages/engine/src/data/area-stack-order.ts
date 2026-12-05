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
      fn: (firstSeen) => [
        ...firstSeen.filter((series) => selected.has(series)),
        ...firstSeen.filter((series) => !selected.has(series)),
      ],
    };
  }

  const { field, type, sort } = order;
  const direction = sort === 'descending' ? -1 : 1;
  return {
    key: JSON.stringify(['order', field, sort, type, stack]),
    fn: (firstSeen) => {
      // A later row at the same x wins, as it does when the stack pivots
      // multiple observations.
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

      const values = firstSeen.map((series) => ({
        series,
        value: field === colorField ? series : orderValue(lastRows.get(series)?.row[field], type),
      }));
      const compareAsText = values.some(({ value }) => typeof value === 'string');
      const ranked = values
        .filter(
          (entry): entry is { series: string; value: string | number } => entry.value !== undefined,
        )
        .sort((a, b) => {
          const comparison =
            !compareAsText && typeof a.value === 'number' && typeof b.value === 'number'
              ? a.value - b.value
              : String(a.value).localeCompare(String(b.value));
          return direction * comparison;
        });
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
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (type === 'quantitative') return finiteNumber(value);
  if (type === 'temporal') return timestamp(value);
  if (typeof value === 'string') return value;
  return undefined;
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

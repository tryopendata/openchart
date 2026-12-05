import type { DataRow, OrderEncoding } from '@opendata-ai/openchart-core';

export type SeriesOrder = (firstSeen: string[]) => string[];
export type AreaStackOrder = { fn: SeriesOrder; key: string };

/** Resolve the series order for a stacked area. Returns undefined when nothing reorders. */
export function resolveAreaStackOrder(
  _encoding: { order?: OrderEncoding; color?: unknown; y?: { stack?: unknown } },
  _highlight: string[] | undefined,
  _rows: DataRow[],
): AreaStackOrder | undefined {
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

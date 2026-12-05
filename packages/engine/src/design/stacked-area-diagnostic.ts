import type { ChartLayout, ChartSpec, DesignDiagnostic } from '@opendata-ai/openchart-core';
import { extent } from 'd3-array';
import { computeAreaStack } from '../data/area-stack';
import { highlightOf, resolveAreaStackOrder } from '../data/area-stack-order';
import { finiteNumber } from '../data/finite-number';

export function stackedAreaDiagnostics(spec: ChartSpec, layout: ChartLayout): DesignDiagnostic[] {
  const mark = typeof spec.mark === 'string' ? spec.mark : spec.mark.type;
  const { x, y, color } = spec.encoding;
  if (mark !== 'area' || !x || y?.type !== 'quantitative' || !color || !('field' in color))
    return [];
  const stack = y.stack;
  if (stack === false || stack === null) return [];

  const colorField = color.field;
  let data = spec.data;
  if (spec.hiddenSeries?.length) {
    const hidden = new Set(spec.hiddenSeries);
    data = data.filter((row) => !hidden.has(String(row[colorField])));
  }

  const {
    stackedData,
    missingBoundaries,
    extent: stackExtent,
  } = computeAreaStack(
    data,
    x.field,
    y.field,
    colorField,
    x.type,
    stack,
    undefined,
    resolveAreaStackOrder(spec.encoding, highlightOf(color), data),
  );
  const axisExtent = layout.yInvert
    ? Math.abs(layout.yInvert.topData - layout.yInvert.bottomData)
    : stackExtent[1] - stackExtent[0];
  const threshold = axisExtent * 0.1;
  if (!Number.isFinite(threshold) || threshold <= 0) return [];

  const totals = new Map<string, number>();
  for (const layer of stackedData) {
    let min = Infinity;
    let max = -Infinity;
    for (const point of layer) {
      const key = String(point.data.__x__);
      if (missingBoundaries.has(key)) continue;
      // Normalized stacks plot shares. Zero and centered stacks plot raw
      // values, including the sign of each contribution to the total.
      const value =
        stack === 'normalize' ? point[1] - point[0] : finiteNumber(point.data[layer.key]);
      if (value === undefined || !Number.isFinite(value)) continue;
      min = Math.min(min, value);
      max = Math.max(max, value);
      totals.set(key, (totals.get(key) ?? 0) + value);
    }
    if (max - min >= threshold) return [];
  }

  const [minTotal, maxTotal] = extent(totals.values());
  if (minTotal === undefined || maxTotal === undefined || maxTotal - minTotal >= threshold)
    return [];
  return [
    {
      code: 'area.stacked-flat',
      severity: 'warning',
      status: 'failed',
      origin: stack === undefined ? 'default' : 'author',
      path: '/encoding/y/stack',
      viewport: layout.dimensions,
      message:
        "Stacked areas hide small changes: no series moves more than 10% of the axis. Consider a line chart, or stack: 'normalize' if the total isn't the point.",
    },
  ];
}

/**
 * Scatter / bubble chart module.
 *
 * Exports the scatter chart renderer and computation functions.
 */

import type { ChartRenderer } from '../registry';
import { computeScatterMarks } from './compute';
import { computeTrendLine } from './trendline';

// ---------------------------------------------------------------------------
// Scatter chart renderer
// ---------------------------------------------------------------------------

/**
 * Scatter chart renderer.
 *
 * Produces point marks for each data point, optionally with size encoding
 * for bubbles and a trend line overlay.
 */
export const scatterRenderer: ChartRenderer = (spec, scales, chartArea, strategy, theme) => {
  const pointMarks = computeScatterMarks(spec, scales, chartArea, strategy, theme);
  const trendline = spec.markDef.trendline;
  if (!trendline) return pointMarks;

  // Fit the rendered points in screen coordinates, after scaling and filtering.
  const config = trendline === true ? undefined : trendline;
  const stroke = config?.stroke ?? theme?.colors.axis;
  const line = computeTrendLine(pointMarks, stroke, config?.strokeWidth);
  if (!line) return pointMarks;
  return config?.layer === 'above' ? [...pointMarks, line] : [line, ...pointMarks];
};

// ---------------------------------------------------------------------------
// Public exports
// ---------------------------------------------------------------------------

export { computeScatterMarks } from './compute';
export { computeTrendLine } from './trendline';

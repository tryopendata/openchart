/**
 * Column chart module (vertical bars).
 *
 * Exports the column chart renderer and computation functions.
 */

import { attachValueLabels } from '../bar/value-labels';
import type { ChartRenderer } from '../registry';
import { computeColumnMarks } from './compute';
import { computeColumnLabels, simpleColumns } from './labels';

// ---------------------------------------------------------------------------
// Column chart renderer
// ---------------------------------------------------------------------------

/** Build column marks with value labels in their resolved frame.
 * @throws Propagates formatter and text measurement errors.
 */
export const columnRenderer: ChartRenderer = (
  spec,
  scales,
  chartArea,
  strategy,
  theme,
  _containerWidth,
  labelPlan,
  measureText,
) => {
  const marks = computeColumnMarks(spec, scales, chartArea, strategy, theme);

  return attachValueLabels(
    spec,
    marks,
    chartArea,
    theme,
    'y',
    computeColumnLabels,
    labelPlan,
    measureText,
    simpleColumns(spec),
  );
};

// ---------------------------------------------------------------------------
// Public exports
// ---------------------------------------------------------------------------

export { computeColumnMarks } from './compute';
export { computeColumnLabels } from './labels';

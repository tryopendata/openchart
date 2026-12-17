/**
 * Bar chart module (horizontal bars).
 *
 * Exports the bar chart renderer and computation functions.
 */

import type { ChartRenderer } from '../registry';
import { computeBarMarks } from './compute';
import { computeBarLabels } from './labels';
import { attachValueLabels } from './value-labels';

// ---------------------------------------------------------------------------
// Bar chart renderer
// ---------------------------------------------------------------------------

/** Build bar marks with value labels in their resolved frame.
 * @throws Propagates formatter and text measurement errors.
 */
export const barRenderer: ChartRenderer = (
  spec,
  scales,
  chartArea,
  strategy,
  theme,
  containerWidth,
  labelPlan,
  measureText,
) => {
  const marks = computeBarMarks(
    spec,
    scales,
    chartArea,
    strategy,
    containerWidth,
    theme,
    undefined,
    labelPlan,
  );

  return attachValueLabels(
    spec,
    marks,
    chartArea,
    theme,
    'x',
    computeBarLabels,
    labelPlan,
    measureText,
  );
};

// ---------------------------------------------------------------------------
// Public exports
// ---------------------------------------------------------------------------

export { computeBarMarks } from './compute';
export { computeBarLabels } from './labels';

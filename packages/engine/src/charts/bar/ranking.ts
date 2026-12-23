/** Eligibility and measured space for a single right-aligned ranking. */
import type { NormalizedChartSpec } from '../../compiler/types';
import { finiteNumber } from '../../data/finite-number';
import { estimateBandStep } from '../../layout/scales';
import { isAuthoredStack, resolveBarArrangement } from './arrangement';
import type { BarLabelPlan, BarLabelPlanOptions } from './label-plan';

const MIN_PLOT_WIDTH = 140;
const MIN_PLOT_SHARE = 0.7;
const ROW_CLEARANCE = 1;

/** Count category bands, including authored empty bands. Duplicate observations share no row. */
export function rankingRows(spec: NormalizedChartSpec): number {
  const { x, y, color, x2 } = spec.encoding;
  const { labels } = spec;
  if (
    spec.markType !== 'bar' ||
    spec.markDef.mirror ||
    labels.placement ||
    labels.density === 'none' ||
    (labels.content && labels.content !== 'value') ||
    labels.highlightedOnly ||
    color ||
    x2 ||
    x?.type !== 'quantitative' ||
    isAuthoredStack(resolveBarArrangement(spec.encoding)) ||
    (y?.type !== 'nominal' && y?.type !== 'ordinal') ||
    (y.scale?.type && y.scale.type !== 'band' && y.scale.type !== 'ordinal') ||
    spec.frame?.right !== undefined
  )
    return 0;

  const categories = new Set<string>();
  for (const row of spec.data) {
    const category = String(row[y.field] ?? '');
    const value = finiteNumber(row[x.field]);
    if (categories.has(category) || (value !== undefined && value < 0)) return 0;
    categories.add(category);
  }
  return y.scale?.domain ? new Set(y.scale.domain.map(String)).size : categories.size;
}

/** Test the plot left by the proposed column, including header wrapping and reference lanes. */
export function rankingFits(
  spec: NormalizedChartSpec,
  options: BarLabelPlanOptions,
  column: BarLabelPlan,
  labelHeight: number,
): boolean {
  const width = options.availableWidth;
  if (width - column.reserveRight < Math.max(MIN_PLOT_WIDTH, width * MIN_PLOT_SHARE)) return false;
  const height = options.plotHeightForPlan?.(column) ?? options.availableHeight ?? 0;
  const step = estimateBandStep(spec.encoding.y?.scale, height, options.rankingRows ?? 0);
  return step >= labelHeight + ROW_CLEARANCE;
}

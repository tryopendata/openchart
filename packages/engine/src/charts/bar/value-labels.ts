/** Bind value formats, visibility and fit decisions to bar and column marks. */
import type { MeasureTextFn, Rect, RectMark, ResolvedTheme } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../../compiler/types';
import { resolveFieldFormatter } from '../../format/field-format';
import { filterByDensity } from '../_shared/density-filter';
import { filterHighlighted } from '../_shared/highlight-filter';
import { resolveBarArrangement } from './arrangement';
import type { BarLabelPlan } from './label-plan';
import type { computeBarLabels } from './labels';
import { stackTotals } from './labels';
import { overlayLabelSlots } from './overlay';

function labelInputs(
  spec: NormalizedChartSpec,
  marks: RectMark[],
  theme: ResolvedTheme,
  axis: 'x' | 'y',
) {
  const channel = spec.encoding[axis];
  const valueField = channel && 'field' in channel ? channel.field : undefined;
  // A normalized stack labels each segment with its share of the stack,
  // formatted as a percent like the normalized axis unless a format is set.
  const totals =
    valueField && resolveBarArrangement(spec.encoding).mode === 'normalize'
      ? stackTotals(marks, valueField)
      : undefined;
  const labelFormatter = resolveFieldFormatter({
    locale: theme.locale,
    surfaceFormat: spec.labels.format || channel?.format || (totals ? '.0%' : undefined),
    channelFormat: channel && 'format' in channel ? channel.format : undefined,
    values:
      valueField && totals
        ? marks.map((mark) => {
            const total = totals.get(mark.stackGroup ?? '') ?? 0;
            return total > 0 ? Number(mark.data[valueField]) / total : 0;
          })
        : valueField
          ? (spec.formatData ?? spec.data).map((r) => r[valueField])
          : [],
  });
  const color = spec.encoding.color;
  const targetMarks = spec.labels.highlightedOnly
    ? filterHighlighted(marks, spec.highlight, color && 'field' in color ? color.field : undefined)
    : marks;
  return { valueField, labelFormatter, totals, targetMarks };
}

/**
 * Apply the same density filter to the candidates and to their destination marks.
 * @throws Propagates formatter and text measurement errors.
 */
export function attachValueLabels(
  spec: NormalizedChartSpec,
  marks: RectMark[],
  chartArea: Rect,
  theme: ResolvedTheme,
  axis: 'x' | 'y',
  computeLabels: typeof computeBarLabels,
  labelPlan?: BarLabelPlan,
  measureText?: MeasureTextFn,
  simple = false,
): RectMark[] {
  const { valueField, labelFormatter, totals, targetMarks } = labelInputs(spec, marks, theme, axis);
  // Group membership precedes missing-value and highlight filtering. Either
  // can leave a single visible series in a subdivided category band.
  const labelField = spec.encoding[axis === 'x' ? 'y' : 'x']?.field;
  const grouped =
    axis === 'x' &&
    resolveBarArrangement(spec.encoding).mode === 'group' &&
    marks[0]?.seriesKey !== undefined &&
    labelField !== undefined &&
    new Set(spec.data.map((row) => String(row[labelField]))).size < spec.data.length;
  const labels = computeLabels(
    targetMarks,
    chartArea,
    spec.labels.density,
    labelFormatter,
    spec.labels.prefix,
    valueField,
    spec.labels.color,
    theme.isDark,
    labelPlan?.rankingFontSize ?? spec.labels.fontSize,
    spec.labels.suffix,
    theme.fonts.family,
    {
      content: spec.labels.content,
      labelField,
      grouped,
      simple,
      stackTotals: totals,
      overlay: overlayLabelSlots(marks, theme.colors.neutral.surface),
      placement: labelPlan?.placement ?? spec.labels.placement,
      columnWidth: labelPlan?.columnWidth,
      measureText,
      surface: theme.colors.neutral.surface,
    },
  );
  const labelMarks = filterByDensity(targetMarks, spec.labels.density);
  for (let i = 0; i < labelMarks.length && i < labels.length; i++) {
    labelMarks[i].label = labels[i];
  }

  return marks;
}

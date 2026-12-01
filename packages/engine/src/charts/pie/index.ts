/**
 * Pie and donut chart module.
 *
 * Exports pie and donut chart renderers and computation functions.
 */

import type {
  ArcMark,
  LayoutStrategy,
  MeasureTextFn,
  Rect,
  ResolvedTheme,
  TextMarkLayout,
} from '@opendata-ai/openchart-core';
import { resolveMeasurer } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../../compiler/types';
import { resolveFieldFormatter } from '../../format/field-format';
import type { ResolvedScales } from '../../layout/scales';
import type { ChartRenderer } from '../registry';
import { computePieMarks } from './compute';
import { computePieLabels, type PieLabelOptions, pieLabelReserve } from './labels';

/** Compute actual slice texts, including grouped slices, before fitting the sweep. */
function pieMarksWithLabels(
  spec: NormalizedChartSpec,
  scales: ResolvedScales,
  chartArea: Rect,
  strategy: LayoutStrategy,
  theme: ResolvedTheme,
): ArcMark[] {
  const sliceValues: number[] = [];
  const options = { ...pieLabelOptions(spec, theme), values: sliceValues };
  const innerRadius = spec.markDef.innerRadius ?? 0;
  let marks = computePieMarks(
    spec,
    scales,
    chartArea,
    strategy,
    innerRadius,
    theme,
    0,
    0,
    sliceValues,
  );
  if (spec.labels.density !== 'none') {
    const leftTexts: string[] = [];
    const rightTexts: string[] = [];
    for (const label of computePieLabels(marks, chartArea, 'all', theme.colors.text, options)) {
      const mark = label.index !== undefined ? marks[label.index] : undefined;
      if (!mark) continue;
      const isRight = Math.sin((mark.startAngle + mark.endAngle) / 2) > 0;
      (isRight ? rightTexts : leftTexts).push(label.text);
    }
    const fitted = computePieMarks(
      spec,
      scales,
      chartArea,
      strategy,
      innerRadius,
      theme,
      pieLabelReserve(leftTexts, 11),
      pieLabelReserve(rightTexts, 11),
      sliceValues,
    );
    if (fitted[0] && fitted[0].outerRadius < 0.15 * Math.min(chartArea.width, chartArea.height)) {
      return marks;
    }
    marks = fitted;
  }
  const labels = computePieLabels(
    marks,
    chartArea,
    spec.labels.density,
    theme.colors.text,
    options,
  );
  for (const label of labels) {
    if (label.index !== undefined && marks[label.index]) marks[label.index].label = label;
  }
  return marks;
}

/**
 * Theme-derived label options. `labels.format` is the author asking for the
 * raw value on each slice; without it the label carries the percent share.
 */
function pieLabelOptions(spec: NormalizedChartSpec, theme: ResolvedTheme): PieLabelOptions {
  const options = {
    fontFamily: theme.fonts.family,
    prefix: spec.labels.prefix,
    suffix: spec.labels.suffix,
  };
  const valueChannel = spec.encoding.y ?? spec.encoding.x;
  const valueField =
    valueChannel && 'field' in valueChannel ? (valueChannel.field as string) : undefined;
  if (!spec.labels.format) return options;
  const formatter = resolveFieldFormatter({
    locale: theme.locale,
    surfaceFormat: spec.labels.format,
    values: valueField ? spec.data.map((r) => r[valueField]) : [],
  });
  return { ...options, valueField, formatValue: formatter };
}

/**
 * Decorative center stat for a donut, opt in via `mark.centerLabel`. The value
 * fits the hole down to 11px; a caption that is too wide is omitted. The stat
 * is decorative because the number is already in the data the slices describe.
 */
function centerLabelMarks(
  spec: NormalizedChartSpec,
  marks: ArcMark[],
  theme: ResolvedTheme,
  measureText?: MeasureTextFn,
): TextMarkLayout[] {
  const config = spec.markDef.centerLabel;
  if (!config || marks.length === 0) return [];
  const text = typeof config === 'string' ? config : config.text;
  if (!text) return [];
  let subtitle = typeof config === 'string' ? undefined : config.subtitle;
  const { center } = marks[0];
  const measure = resolveMeasurer(measureText);
  const availableWidth = 2 * marks[0].innerRadius * 0.8;
  let valueSize = theme.fonts.sizes.metricValue;
  const captionSize = theme.fonts.sizes.small;
  const valueWidth = measure(text, valueSize, theme.fonts.weights.semibold).width;
  if (valueWidth > availableWidth) {
    if (measure(text, 11, theme.fonts.weights.semibold).width > availableWidth) return [];
    valueSize = Math.max(11, Math.floor((valueSize * availableWidth) / valueWidth));
    if (measure(text, valueSize, theme.fonts.weights.semibold).width > availableWidth)
      valueSize = 11;
  }
  if (
    subtitle &&
    measure(subtitle, captionSize, theme.fonts.weights.normal).width > availableWidth
  ) {
    subtitle = undefined;
  }
  // Two-line block is centered on the hole: shift the value up by half the
  // caption's line box so the pair reads as one optically centered unit.
  const valueY = subtitle ? center.y - captionSize * 0.6 : center.y;

  const out: TextMarkLayout[] = [
    {
      type: 'textMark',
      key: 'oc-center-value',
      x: center.x,
      y: valueY,
      text,
      fill: theme.colors.text,
      fontSize: valueSize,
      fontWeight: theme.fonts.weights.semibold,
      fontFamily: theme.fonts.family,
      textAnchor: 'middle',
      dominantBaseline: 'central',
      data: {},
      aria: { decorative: true },
    },
  ];
  if (subtitle) {
    out.push({
      type: 'textMark',
      key: 'oc-center-subtitle',
      x: center.x,
      y: valueY + valueSize * 0.75 + captionSize * 0.4,
      text: subtitle,
      fill: theme.colors.axis,
      fontSize: captionSize,
      fontWeight: theme.fonts.weights.normal,
      fontFamily: theme.fonts.family,
      textAnchor: 'middle',
      dominantBaseline: 'central',
      data: {},
      aria: { decorative: true },
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pie chart renderer
// ---------------------------------------------------------------------------

export const pieRenderer: ChartRenderer = (spec, scales, chartArea, strategy, theme) => {
  return pieMarksWithLabels(spec, scales, chartArea, strategy, theme);
};

// ---------------------------------------------------------------------------
// Donut chart renderer
// ---------------------------------------------------------------------------

export const donutRenderer: ChartRenderer = (
  spec,
  scales,
  chartArea,
  strategy,
  theme,
  _containerWidth,
  _labelPlan,
  measureText,
) => {
  const marks = pieMarksWithLabels(spec, scales, chartArea, strategy, theme);

  return [...marks, ...centerLabelMarks(spec, marks, theme, measureText)];
};

// ---------------------------------------------------------------------------
// Public exports
// ---------------------------------------------------------------------------

export { computePieMarks } from './compute';
export { computePieLabels } from './labels';

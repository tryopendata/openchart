/**
 * Shared value-formatting helpers for the endpoint-labels predictor and
 * compute pass. Keeping the format-string path in one place guarantees
 * predicted column width matches the eventual rendered text.
 */

import type {
  EndpointLabelContent,
  MeasureTextFn,
  NumberFormatter,
  ResolvedTheme,
} from '@opendata-ai/openchart-core';
import { defaultNumberFormatter, estimateTextWidth, wrapText } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../compiler/types';
import { finiteNumber } from '../data/finite-number';
import { isStackedArea } from '../legend/suppression';
import {
  ENDPOINT_LABEL_FONT_WEIGHT,
  ENDPOINT_LINE_HEIGHT,
  ENDPOINT_VALUE_FONT_WEIGHT,
} from './constants';

const defaultFmt = /* @__PURE__ */ defaultNumberFormatter();

/**
 * Format a value for an endpoint label. When a pre-built formatter is
 * supplied (resolved from the spec's format/encoding), it is used directly.
 * Otherwise falls back to the smart default (compact notation with
 * magnitude-aware units).
 */
export function formatEndpointValue(
  value: number | string | null,
  formatter?: NumberFormatter | null,
  locale?: string,
): string {
  if (value == null) return '';
  if (typeof value === 'string') {
    const number = finiteNumber(value);
    return formatter && number !== undefined ? formatter(number) : value;
  }
  if (formatter) return formatter(value);
  return (locale ? defaultNumberFormatter({ locale }) : defaultFmt)(value);
}

/**
 * Compose the single-line text an endpoint entry renders when the spec sets
 * `endpointLabels.content`. `'label value'` joins the series name and its
 * formatted value on one line, which is the slope-chart convention. Returns
 * the series name alone when the value is empty so a missing value never
 * leaves a trailing space.
 */
export function composeEndpointText(
  content: EndpointLabelContent,
  label: string,
  value: string,
): string {
  if (content === 'label') return label;
  if (content === 'value') return value;
  return value ? `${label} ${value}` : label;
}

/**
 * Resolve the content mode for one column from the config's `content` field,
 * which accepts either a single mode for both columns or a per-side object.
 * Returns undefined when unset (the classic name-plus-value-below layout).
 */
export function resolveEndpointContent(
  content:
    | EndpointLabelContent
    | { leading?: EndpointLabelContent; trailing?: EndpointLabelContent }
    | undefined,
  side: 'leading' | 'trailing',
): EndpointLabelContent | undefined {
  if (content == null) return undefined;
  if (typeof content === 'string') return content;
  return content[side];
}

/** Implicit stacked-band labels identify the band without a value or date qualifier. */
export function endpointNamesOnly(spec: NormalizedChartSpec): boolean {
  return isStackedArea(spec) && spec.endpointLabels === undefined;
}

/** Measure the same wrapped text and vertical spacing in prediction and placement. */
export function measureEndpointText(
  label: string,
  value: string,
  date: string | undefined,
  wrapWidth: number,
  theme: ResolvedTheme,
  measureText?: MeasureTextFn,
): { labelLines: string[]; width: number; height: number } {
  const { endpointLabel, endpointValue } = theme.fonts.sizes;
  const measure = (text: string, size: number, weight: number) =>
    measureText?.(text, size, weight).width ?? estimateTextWidth(text, size, weight);
  const labelLines = wrapText(
    label,
    endpointLabel,
    ENDPOINT_LABEL_FONT_WEIGHT,
    wrapWidth,
    measureText,
  );
  const valueLines = [value, date].filter((line): line is string => !!line);
  let width = 0;
  for (const line of labelLines)
    width = Math.max(width, measure(line, endpointLabel, ENDPOINT_LABEL_FONT_WEIGHT));
  for (const line of valueLines)
    width = Math.max(width, measure(line, endpointValue, ENDPOINT_VALUE_FONT_WEIGHT));
  const height =
    labelLines.length * endpointLabel * ENDPOINT_LINE_HEIGHT +
    valueLines.length * (endpointValue * ENDPOINT_LINE_HEIGHT + theme.spacing.endpointValueGap);
  return { labelLines, width, height };
}

import type {
  EncodingChannel,
  FieldMetadata,
  GeoMapLineSizeSample,
  MeasureTextFn,
  ResolvedTheme,
  TextStyle,
} from '@opendata-ai/openchart-core';
import { estimateTextWidth, truncateToWidth } from '@opendata-ai/openchart-core';
import type { ResolvedSizeScale } from '../compile/size-scale';
import { formatValue, pickValues, sizeLegendTitleStyle } from './size';

const SAMPLE_LENGTH = 28;
// Sample length plus 8. Literal so a bare import of the engine can drop it.
const LABEL_X = 36;
const ROW_GAP = 4;

/** Measure a stroke-width key using the same widths as the encoded flow lines. */
export function computeLineSizeLegendContent(
  { domain, scale }: ResolvedSizeScale,
  channel: EncodingChannel,
  theme: ResolvedTheme,
  {
    locale,
    fields,
    measureText,
    maxWidth = Infinity,
  }: {
    locale?: string;
    fields?: Record<string, FieldMetadata>;
    measureText?: MeasureTextFn;
    maxWidth?: number;
  },
) {
  const metadataLabel = fields?.[channel.field]?.label;
  const fullTitle =
    (typeof channel.title === 'string'
      ? channel.title
      : typeof metadataLabel === 'string'
        ? metadataLabel
        : channel.field) || undefined;
  const titleStyle = fullTitle ? sizeLegendTitleStyle(theme) : undefined;
  const labelStyle: TextStyle = {
    ...sizeLegendTitleStyle(theme),
    fontWeight: theme.fonts.weights.normal,
    lineHeight: 1.2,
    fontVariant: 'tabular-nums',
  };
  const measure = (text: string, style: TextStyle) =>
    measureText?.(text, style.fontSize, style.fontWeight) ?? {
      width: estimateTextWidth(text, style.fontSize, style.fontWeight),
      height: style.fontSize,
    };
  const measureWidth = (text: string, size: number, weight?: number) =>
    measureText?.(text, size, weight).width ?? estimateTextWidth(text, size, weight);
  const title =
    fullTitle && titleStyle
      ? truncateToWidth(
          fullTitle,
          maxWidth,
          titleStyle.fontSize,
          titleStyle.fontWeight,
          measureWidth,
        )
      : undefined;
  const titleMetrics = title && titleStyle ? measure(title, titleStyle) : undefined;
  const titleY = titleStyle?.fontSize;
  let height =
    titleStyle && titleMetrics
      ? Math.max(titleStyle.fontSize * 1.3, titleMetrics.height) + ROW_GAP
      : 0;
  let width = titleMetrics?.width ?? 0;
  // The circle key omits zero and rounds its lowest sample. For strokes both
  // endpoints read as real widths, so include them explicitly.
  const [lo, hi] = domain;
  const interior = pickValues(domain, scale)
    .slice(1, 2)
    .filter((value) => value > lo && value < hi);
  const samples: GeoMapLineSizeSample[] = [...new Set([lo, ...interior, hi])]
    .map((value) => ({ value, strokeWidth: scale(value) }))
    .sort((a, b) => a.strokeWidth - b.strokeWidth)
    .map(({ value, strokeWidth }) => {
      const label = formatValue(
        value,
        typeof channel.format === 'string' ? channel.format : undefined,
        locale ?? theme.locale,
      );
      const metrics = measure(label, labelStyle);
      const rowHeight = Math.max(strokeWidth, labelStyle.fontSize * 1.2, metrics.height);
      const y = height + rowHeight / 2;
      height += rowHeight + ROW_GAP;
      width = Math.max(width, LABEL_X + metrics.width);
      return {
        value,
        label,
        strokeWidth,
        x1: 0,
        x2: SAMPLE_LENGTH,
        y,
        labelX: LABEL_X,
        labelY: y + labelStyle.fontSize * 0.35,
      };
    });
  return { samples, width, height, title, titleStyle, titleY, labelStyle };
}

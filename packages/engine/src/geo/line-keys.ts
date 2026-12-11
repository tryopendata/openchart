import type {
  CategoricalLegendLayout,
  ContinuousLegendLayout,
  FieldMetadata,
  GeoMapLineSizeLegendLayout,
  GeoMapLinesLayer,
  LegendEntry,
  MeasureTextFn,
  Point,
  ResolvedTheme,
  TextStyle,
} from '@opendata-ai/openchart-core';
import {
  computeFieldFormatContext,
  defaultNumberFormatter,
  resolveNumberFormatter,
  truncateToWidth,
} from '@opendata-ai/openchart-core';
import { CONTINUOUS_LABEL_GAP } from '../legend/continuous';
import type { computeLineSizeLegendContent } from '../legend/line-size';
import {
  CATEGORICAL_ENTRY_GAP,
  CATEGORICAL_SWATCH_GAP,
  CATEGORICAL_SWATCH_SIZE,
  categoricalOverlayWidth,
  measureGeoContinuousKey,
  measureOverlayKeyCaption,
  placeOverlayCategoricalKey,
  placeOverlayContinuousKey,
  wrapCategoricalEntries,
} from './layout';
import { mapColorLegendContent } from './legend-semantics';
import type { LineColorResolution, LineScales } from './lines';

/** Measure the color key before reserving a map frame, then place it in that frame. */
export function measureLineKeys(
  scales: LineScales | undefined,
  {
    theme,
    fields,
    availableWidth,
    keyTextWidth,
    keyStyle,
    categoryStyle,
    rangeStyle,
    measureText,
    measureSideText,
    rowHeight,
    sideRowHeight,
    sideRangeRowHeight,
    swatchChipFill,
  }: {
    theme: ResolvedTheme;
    fields?: Record<string, FieldMetadata>;
    availableWidth: number;
    keyTextWidth: number;
    keyStyle: TextStyle;
    categoryStyle: TextStyle;
    rangeStyle: TextStyle;
    measureText: MeasureTextFn;
    measureSideText: MeasureTextFn;
    rowHeight: number;
    sideRowHeight: number;
    sideRangeRowHeight: number;
    swatchChipFill: string;
  },
) {
  const color = scales?.color;
  if (!color || color.kind === 'fixed' || color.channel.legend === null) return null;

  const { channel } = color;
  const caption = measureOverlayKeyCaption(channel, fields?.[channel.field], {
    width: Math.max(1, Math.min(keyTextWidth, availableWidth)),
    style: keyStyle,
    titleWeight: theme.fonts.weights.medium,
    measure: measureText,
  });
  const captionWidth = Math.max(
    0,
    ...caption
      .rows(0, 0)
      .map(({ text, style }) => measureSideText(text, style.fontSize, style.fontWeight).width),
  );
  const labelWidth = (label: string) =>
    measureText(label, categoryStyle.fontSize, categoryStyle.fontWeight).width;
  const fitLabel = (label: string, budget: number) =>
    Math.min(labelWidth(label), labelWidth('…')) <= budget
      ? truncateToWidth(label, budget, categoryStyle.fontSize, categoryStyle.fontWeight, labelWidth)
      : '';

  if (color.kind === 'continuous') {
    const format = typeof channel.format === 'string' ? channel.format : undefined;
    const content = mapColorLegendContent(
      color.values,
      { ...channel, format },
      color.scale,
      theme,
      availableWidth,
    );
    if (!content) return { kind: 'unfit' as const };
    const { barWidth } = content;
    for (const tick of content.ticks) {
      const budget =
        tick.anchor === 'start'
          ? barWidth - tick.x
          : tick.anchor === 'end'
            ? tick.x
            : 2 * Math.min(tick.x, barWidth - tick.x);
      if (labelWidth(tick.label) <= budget) continue;
      tick.anchor = tick.x <= barWidth / 2 ? 'start' : 'end';
      tick.label = fitLabel(tick.label, tick.anchor === 'start' ? barWidth - tick.x : tick.x);
    }
    const extent = measureGeoContinuousKey({
      content,
      labelStyle: rangeStyle,
      measureText: measureSideText,
    });
    const width = Math.max(extent.width, captionWidth);
    const height =
      caption.height +
      content.barHeight +
      CONTINUOUS_LABEL_GAP +
      Math.ceil(theme.fonts.sizes.small * 1.3) * (content.labelRows ?? 1);
    const context = { ...computeFieldFormatContext(color.values), locale: theme.locale };
    return {
      kind: 'continuous' as const,
      width,
      height,
      sideHeight:
        content.mode === 'gradient'
          ? height
          : caption.height + content.bins.length * sideRangeRowHeight,
      sideContentWidth: content.mode === 'gradient' ? barWidth : 0,
      captionWidth,
      captionHeight: caption.height,
      classes: color.scale.kind === 'classed' ? color.scale.classes : undefined,
      format: resolveNumberFormatter(format, context) ?? defaultNumberFormatter(context),
      place(x: number, y: number, position: ContinuousLegendLayout['position']) {
        return placeOverlayContinuousKey(
          content,
          { x, y, width, height },
          position,
          rangeStyle,
          extent.inset,
          caption.height,
          caption.rows(x, y),
        );
      },
    };
  }

  const swatchSpace = CATEGORICAL_SWATCH_SIZE + CATEGORICAL_SWATCH_GAP + CATEGORICAL_ENTRY_GAP;
  if (!color.colors.size) return null;
  const budget = availableWidth - swatchSpace;
  if (budget <= 0) return { kind: 'unfit' as const };
  const categories = [...color.colors];
  const entries: LegendEntry[] = categories.map(([label, color]) => ({
    label: fitLabel(label, budget),
    color,
    shape: 'line',
  }));
  if (entries.some(({ label }, index) => !label && categories[index][0]))
    return { kind: 'unfit' as const };
  const widths = entries.map(({ label }) => swatchSpace + labelWidth(label));
  const rows = wrapCategoricalEntries(widths, availableWidth);
  const width = categoricalOverlayWidth(rows, widths, captionWidth);
  const height = caption.height + ((rows.at(-1)?.row ?? 0) + 1) * rowHeight;
  return {
    kind: 'categorical' as const,
    width,
    height,
    sideHeight: caption.height + entries.length * sideRowHeight,
    sideContentWidth: widths.reduce(
      (max, width) => Math.max(max, width - CATEGORICAL_ENTRY_GAP),
      0,
    ),
    captionWidth,
    captionHeight: caption.height,
    place(x: number, y: number, position: CategoricalLegendLayout['position']) {
      return placeOverlayCategoricalKey({
        bounds: { x, y, width: position === 'top-left' ? width : availableWidth, height },
        position,
        entries,
        labelStyle: categoryStyle,
        swatchChipFill,
        rowHeight,
        rows,
        widths,
        entryTop: () => caption.height,
        textRows: caption.rows(x, y),
      });
    },
  };
}

/** Place the measured width samples within the map's size key stack. */
export function placeLineSizeKey(
  content: ReturnType<typeof computeLineSizeLegendContent>,
  placement: Point,
  position: GeoMapLineSizeLegendLayout['position'],
  lines: GeoMapLinesLayer | undefined,
  lineColor: LineColorResolution | undefined,
  theme: ResolvedTheme,
): GeoMapLineSizeLegendLayout {
  const { width, height, ...samples } = content;
  return {
    type: 'line-size',
    position,
    bounds: { x: placement.x, y: placement.y, width, height },
    // Flows colored by data get a neutral sample, matching the circle size key.
    stroke:
      lines?.color && !('value' in lines.color)
        ? theme.colors.neutral[400]
        : lineColor?.kind === 'fixed'
          ? lineColor.color
          : theme.colors.text,
    ...samples,
  };
}

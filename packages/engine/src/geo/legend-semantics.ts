import {
  type ContinuousLegendTick,
  computeFieldFormatContext,
  defaultNumberFormatter,
  type EncodingChannel,
  estimateTextWidth,
  type ResolvedTheme,
  resolveNumberFormatter,
} from '@opendata-ai/openchart-core';
import {
  type ClassScale,
  CONTINUOUS_BAR_HEIGHT,
  CONTINUOUS_BINNED_BAR_HEIGHT,
  type ContinuousLegendContent,
} from '../legend/continuous';
import type { MapColorScale } from './color-scale';

/** Builds a map legend from the scale that paints its marks. */
export function mapColorLegendContent(
  values: number[],
  channel: EncodingChannel,
  scale: MapColorScale | undefined,
  theme: ResolvedTheme,
  availableWidth: number,
): ContinuousLegendContent | null {
  const preferred = Math.min(220, Math.max(160, Math.round(availableWidth * 0.4)));
  const barWidth = Math.min(preferred, Math.floor(availableWidth));
  if (!scale || barWidth <= 0) return null;
  const context = { ...computeFieldFormatContext(values), locale: theme.locale };
  const format = resolveNumberFormatter(channel.format, context) ?? defaultNumberFormatter(context);
  if (scale.kind === 'continuous') {
    const { ramp } = scale;
    return {
      mode: 'gradient',
      barWidth,
      barHeight: CONTINUOUS_BAR_HEIGHT,
      colorStops: ramp.stops,
      bins: [],
      ...mapLegendLabels(
        clearRampTicks(
          ramp.ticks,
          (value) => ramp.position(value) * barWidth,
          format,
          theme,
          ramp.domainMid,
        ),
        (value) => ramp.position(value) * barWidth,
        format,
        theme,
        barWidth,
      ),
    };
  }
  const { classes } = scale;
  const width = barWidth / classes.colors.length;
  return {
    mode: 'binned',
    barWidth,
    barHeight: CONTINUOUS_BINNED_BAR_HEIGHT,
    colorStops: [],
    bins: classes.colors.map((color, index) => ({ x: index * width, width, color })),
    ...mapLegendLabels(classes.breaks, (_, index) => (index + 1) * width, format, theme, barWidth),
  };
}

const RAMP_LABEL_GAP = 6;

/**
 * Keep both domain ends and the midpoint, fitting other labels between them.
 */
function clearRampTicks(
  values: number[],
  position: (value: number) => number,
  format: (value: number) => string,
  theme: ResolvedTheme,
  midpoint: number | undefined,
): number[] {
  if (values.length < 3) return values;
  const fontSize = theme.fonts.sizes.small;
  const widthOf = (value: number) =>
    estimateTextWidth(format(value), fontSize, theme.fonts.weights.normal);
  const last = values[values.length - 1];
  const lastLeft = position(last) - widthOf(last);
  const midpointLeft =
    midpoint === undefined ? lastLeft : position(midpoint) - widthOf(midpoint) / 2;
  const kept = [values[0]];
  let keptRight = position(values[0]) + widthOf(values[0]);
  for (const value of values.slice(1, -1)) {
    const half = widthOf(value) / 2;
    const center = position(value);
    if (value !== midpoint) {
      const nextLeft =
        midpoint !== undefined && value < midpoint ? Math.min(midpointLeft, lastLeft) : lastLeft;
      if (center - half < keptRight + RAMP_LABEL_GAP) continue;
      if (center + half > nextLeft - RAMP_LABEL_GAP) continue;
    }
    kept.push(value);
    keptRight = center + half;
  }
  return [...kept, last];
}

function mapLegendLabels(
  values: number[],
  position: (value: number, index: number) => number,
  format: (value: number) => string,
  theme: ResolvedTheme,
  barWidth: number,
) {
  const fontSize = theme.fonts.sizes.small;
  const rowHeight = Math.ceil(fontSize * 1.3);
  const rowEnds: number[] = [];
  const ticks = values.map((value, index): ContinuousLegendTick => {
    const label = format(value);
    const x = position(value, index);
    const width = estimateTextWidth(label, fontSize, theme.fonts.weights.normal);
    const anchor = x - width / 2 < 0 ? 'start' : x + width / 2 > barWidth ? 'end' : 'middle';
    const left = x - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0);
    let row = rowEnds.findIndex((end) => end + 6 <= left);
    if (row < 0) row = rowEnds.length;
    rowEnds[row] = left + width;
    return { value, label, x, anchor, ...(row > 0 ? { offsetY: row * rowHeight } : {}) };
  });
  return { ticks, labelRows: Math.max(1, rowEnds.length) };
}

/** Describes the ramp extent or the full set of class intervals for map alt text. */
export function mapColorScaleDescription(
  scale: MapColorScale,
  format: (value: number) => string,
): string {
  if (scale.kind === 'continuous') {
    const [lo, hi] = scale.ramp.domain;
    return `Color ramp from ${format(lo)} to ${format(hi)}`;
  }
  return `Color ranges: ${scale.classes.colors.map((_, index) => classIntervalText(scale.classes, index, format)).join('; ')}`;
}

/** d3 threshold classes include their lower edge and exclude their upper edge. */
export function classIntervalText(
  scale: ClassScale,
  index: number,
  format: (value: number) => string,
): string {
  const lower = index > 0 ? scale.breaks[index - 1] : undefined;
  const upper = scale.breaks[index];
  if (lower === undefined && upper === undefined) return 'All finite values';
  if (lower === undefined) return `Less than ${format(upper!)}`;
  if (upper === undefined) return `${format(lower)} or greater`;
  return `${format(lower)} inclusive to ${format(upper)} exclusive`;
}

/** Supplied field semantics give the static key a readable name and unit. */
export function mapLegendCaptionCandidate(
  channel: import('@opendata-ai/openchart-core').EncodingChannel,
  metadata?: import('@opendata-ai/openchart-core').FieldMetadata,
): { title: string; unit?: string } {
  const format = channel.format;
  const formatUnit =
    typeof format === 'string'
      ? format.includes('%')
        ? '%'
        : format.includes('$')
          ? '$'
          : undefined
      : undefined;
  return {
    title: channel.title ?? metadata?.label ?? channel.field,
    unit: metadata?.unit ?? formatUnit,
  };
}

/** Neutral context belongs only to the actual middle class containing zero. */
export function mapNeutralClassContext(
  scale: ClassScale,
  format: (value: number) => string,
  neutralColors: readonly string[],
): { index: number; label: string; caption: string } | undefined {
  if (scale.colors.length % 2 !== 1) return undefined;
  const index = Math.floor(scale.colors.length / 2);
  if (
    scale.binIndex(0) !== index ||
    index === 0 ||
    !neutralColors.some((color) => color.toLowerCase() === scale.colors[index].toLowerCase())
  )
    return undefined;
  const lower = scale.breaks[index - 1];
  const upper = scale.breaks[index];
  if (!(lower < 0 && upper > 0)) return undefined;
  return { index, label: format(0), caption: `Near zero: ${format(lower)} to <${format(upper)}` };
}

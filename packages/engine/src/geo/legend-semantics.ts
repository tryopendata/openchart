import {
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
  packContinuousLegendLabels,
  resolveBarWidth,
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
  const barWidth = resolveBarWidth(availableWidth);
  if (!scale || barWidth <= 0) return null;
  const context = { ...computeFieldFormatContext(values), locale: theme.locale };
  const format = resolveNumberFormatter(channel.format, context) ?? defaultNumberFormatter(context);
  if (scale.kind === 'continuous') {
    const { ramp } = scale;
    const position = (value: number) => ramp.position(value) * barWidth;
    return {
      mode: 'gradient',
      barWidth,
      barHeight: CONTINUOUS_BAR_HEIGHT,
      colorStops: ramp.stops,
      bins: [],
      ...packContinuousLegendLabels(
        clearRampTicks(ramp.ticks, position, format, theme, ramp.domainMid),
        position,
        format,
        theme,
        barWidth,
      ),
    };
  }
  const { classes } = scale;
  const width = barWidth / classes.colors.length;
  // Equal quantiles belong to the class after the last matching break. Label that edge once.
  const labelPositions = new Map<number, number>();
  for (const [index, value] of classes.breaks.entries()) {
    labelPositions.set(value, (index + 1) * width);
  }
  return {
    mode: 'binned',
    barWidth,
    barHeight: CONTINUOUS_BINNED_BAR_HEIGHT,
    colorStops: [],
    bins: classes.colors.map((color, index) => ({ x: index * width, width, color })),
    ...packContinuousLegendLabels(
      [...labelPositions.keys()],
      (value) => labelPositions.get(value)!,
      format,
      theme,
      barWidth,
    ),
  };
}

const RAMP_LABEL_GAP = 6;

/**
 * Keep both domain ends and the midpoint, fitting distinct labels between them.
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
  const widthOf = (label: string) => estimateTextWidth(label, fontSize, theme.fonts.weights.normal);
  const first = values[0];
  const last = values[values.length - 1];
  const firstLabel = format(first);
  const lastLabel = format(last);
  const labels = new Set([firstLabel, lastLabel]);
  const lastLeft = position(last) - widthOf(lastLabel);
  const midpointLeft =
    midpoint === undefined ? lastLeft : position(midpoint) - widthOf(format(midpoint)) / 2;
  const kept = [first];
  let keptRight = position(first) + widthOf(firstLabel);
  for (const value of values.slice(1, -1)) {
    const label = format(value);
    const half = widthOf(label) / 2;
    const center = position(value);
    if (value !== midpoint) {
      if (labels.has(label)) continue;
      const nextLeft =
        midpoint !== undefined && value < midpoint ? Math.min(midpointLeft, lastLeft) : lastLeft;
      if (center - half < keptRight + RAMP_LABEL_GAP) continue;
      if (center + half > nextLeft - RAMP_LABEL_GAP) continue;
    }
    kept.push(value);
    labels.add(label);
    keptRight = center + half;
  }
  return [...kept, last];
}

/** Describes the ramp extent or the full set of class intervals for map alt text. */
export function mapColorScaleDescription(
  scale: MapColorScale,
  format: (value: number) => string,
): string {
  if (scale.kind === 'continuous') {
    const {
      domain: [lo, hi],
      domainMid,
    } = scale.ramp;
    const center = domainMid === undefined ? '' : `, centered on ${format(domainMid)}`;
    return `Color ramp from ${format(lo)} to ${format(hi)}${center}`;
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

/**
 * Supplied field semantics give the static key a readable name and unit. A `%` or `$` in the
 * format is not a unit here: the key's formatted labels already show it.
 */
export function mapLegendCaptionCandidate(
  channel: import('@opendata-ai/openchart-core').EncodingChannel,
  metadata?: import('@opendata-ai/openchart-core').FieldMetadata,
): { title: string; unit?: string } {
  return {
    title: channel.title ?? metadata?.label ?? channel.field,
    unit: metadata?.unit,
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

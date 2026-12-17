/** Measure the ticks actually drawn on a band scale, including authored subsets and affixes. */
import {
  type AxisTick,
  type MeasureTextFn,
  type ResolvedTheme,
  truncateRotatedLabel,
} from '@opendata-ai/openchart-core';
import type { ScaleBand } from 'd3-scale';
import type { ResolvedScale } from '../scales';
import { bandLabelStride, resolveBandTickAngle } from './rotation';
import { measureLabel } from './thinning';
import { categoricalTicks, resolveExplicitTicks } from './ticks';

/** Use the same shaping as the axis text for every measurement of a tick. */
export function tickMeasurer(
  theme: ResolvedTheme,
  measure?: MeasureTextFn,
): MeasureTextFn | undefined {
  if (!measure) return undefined;
  return (text, size, weight) => measure(text, size, weight, theme.fonts.family, 'tabular-nums');
}

/** The closest pair can differ from the band step on capped or explicitly listed ticks. */
function tickSpacing(ticks: AxisTick[], step: number) {
  const positions = ticks.map((t) => t.position).sort((a, b) => a - b);
  let spacing = Infinity;
  for (let i = 1; i < positions.length; i++) {
    const distance = positions[i] - positions[i - 1];
    if (distance > 0) spacing = Math.min(spacing, distance);
  }
  return Number.isFinite(spacing) ? spacing : step;
}

/**
 * Apply the rotation ladder and its stride to exactly the same labels in both layout passes.
 * @throws Propagates text measurement errors.
 */
export function fitBandTicks(
  scale: ResolvedScale,
  theme: ResolvedTheme,
  measureText?: MeasureTextFn,
  allowSmaller = false,
  tickSize = theme.fonts.sizes.axisTick,
) {
  const axis = scale.channel.axis || undefined;
  const band = scale.scale as ScaleBand<string>;
  const ticks = axis?.values
    ? resolveExplicitTicks(axis.values, scale)
    : categoricalTicks(scale, 'full');
  const spacing = tickSpacing(ticks, band.step());
  const weight = theme.fonts.weights.normal;
  const measure = (text: string, size: number) => measureLabel(text, size, weight, measureText);

  function trial(size: number) {
    const widest = ticks.reduce((max, tick) => Math.max(max, measure(tick.label, size)), 0);
    const angle = resolveBandTickAngle(
      axis?.labelAngle,
      widest,
      band.bandwidth(),
      ticks.length,
      spacing,
      size,
      // A capped run still identifies one bar among the intervening unlabeled bands.
      axis?.tickCount ? Math.min(spacing, band.step()) : spacing,
    );
    const stride =
      axis?.values || ticks.length < 3 ? 1 : bandLabelStride(widest, angle, size, spacing);
    const retained =
      stride === 1 ? ticks : ticks.filter((_, i) => (ticks.length - 1 - i) % stride === 0);
    const drawn =
      !angle || Math.abs(angle) <= 10
        ? retained
        : retained.map((tick) => {
            const label = truncateRotatedLabel(tick.label, angle, size, weight, measure);
            return label === tick.label ? tick : { ...tick, label, fullLabel: tick.label };
          });
    return { angle, size, ticks: drawn, gridTicks: ticks, spacing };
  }
  const normal = trial(tickSize);
  if (
    !allowSmaller ||
    (normal.ticks.length === ticks.length && !normal.ticks.some((t) => t.fullLabel))
  )
    return normal;
  const compact = trial(12);
  return compact.ticks.length === ticks.length && !compact.ticks.some((t) => t.fullLabel)
    ? compact
    : normal;
}

/** Horizontal slack for small differences between measured and painted advances. */
export const LABEL_EDGE_GUARD = 2;

/**
 * Keep edge-clamped diagonal text on its own band if every ribbon still clears.
 * @throws Propagates text measurement errors.
 */
export function diagonalGutter(
  fit: ReturnType<typeof fitBandTicks>,
  area: { x: number; width: number },
  weight: number,
  measure?: MeasureTextFn,
): number {
  if (fit.angle !== -45 || fit.ticks.length < 2 || area.width <= 0) return 0;
  const { size, spacing, ticks } = fit;
  let extra = 0;
  let widest = 0;
  for (const tick of ticks) {
    const width = measureLabel(tick.label, size, weight, measure);
    widest = Math.max(widest, width);
    const left = area.x + tick.position - (width + size * 0.6) * Math.SQRT1_2;
    const shift = LABEL_EDGE_GUARD - left;
    if (shift <= 0) continue;
    // Increasing the gutter also shrinks the scale. Each pivot moves by the
    // fraction of the additional gutter between that pivot and the right edge.
    extra = Math.max(extra, shift / (1 - tick.position / area.width));
  }
  if (
    extra <= 0 ||
    extra >= area.width ||
    (spacing > extra && bandLabelStride(widest, fit.angle, size, spacing - extra) === 1)
  )
    return 0;
  const narrowed = spacing * (1 - extra / area.width);
  return bandLabelStride(widest, fit.angle, size, narrowed) === 1 ? extra : 0;
}

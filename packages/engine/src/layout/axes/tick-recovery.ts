/**
 * Recovery of continuous tick labels lost at a rounding edge of the target count.
 *
 * The target count rounds the axis length over the density's pixels per tick,
 * and D3 only returns nice steps. A plot a few pixels narrower can therefore
 * fall from step 10 to step 20 and lose every other label, even though the
 * denser labels still fit. This module offers the next denser nice set and
 * keeps it only when its realized spacing is closer to the density's target.
 */

import type { AxisTick } from '@opendata-ai/openchart-core';
import type { ResolvedScale } from '../scales';
import { buildContinuousTicks } from './ticks';

/** What the density asks of the drawn labels. */
export interface SpacingTarget {
  /** Pixels the density aims for between neighbouring labels. */
  pxPerTick: number;
  /** Most labels the density allows on this axis. */
  maxCount: number;
}

/** Mean distance between neighbouring ticks, or Infinity for fewer than two. */
function realizedSpacing(ticks: AxisTick[]): number {
  if (ticks.length < 2) return Number.POSITIVE_INFINITY;
  return Math.abs(ticks[ticks.length - 1].position - ticks[0].position) / (ticks.length - 1);
}

/** Ratio distance from the target, so twice and half the spacing count as equally far. */
function distanceFromTarget(ticks: AxisTick[], pxPerTick: number): number {
  return Math.abs(Math.log(realizedSpacing(ticks) / pxPerTick));
}

/**
 * Return the next denser nice tick set when it sits closer to the density's
 * spacing target than the fitted set and its measured labels do not overlap.
 * Otherwise return the fitted set unchanged. Never removes a tick.
 *
 * @param requestedCount - The count the fitted set was requested with.
 * @param overlaps - Measures labels at the axis's own font and orientation.
 * @throws Propagates text measurement errors from `overlaps`.
 */
export function recoverDenserTicks(
  scale: ResolvedScale,
  fitted: AxisTick[],
  requestedCount: number,
  target: SpacingTarget,
  overlaps: (ticks: AxisTick[]) => boolean,
): AxisTick[] {
  const denser = buildContinuousTicks(scale, requestedCount + 1);
  if (denser.length <= fitted.length || denser.length > target.maxCount) return fitted;
  if (distanceFromTarget(denser, target.pxPerTick) >= distanceFromTarget(fitted, target.pxPerTick))
    return fitted;
  return overlaps(denser) ? fitted : denser;
}

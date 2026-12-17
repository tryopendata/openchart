/** Contrast of translucent graphical marks over a resolved opaque surface. */
import { contrastRatio, isOpaqueColor } from '@opendata-ai/openchart-core';
import { interpolateRgb } from 'd3-interpolate';

const MIN_CONTRAST = 3;

/**
 * Keep density and crossings visible at the lowest qualifying opacity.
 * A translucent authored color or an unattainable target keeps its original treatment.
 */
export function markOpacity(
  ink: string,
  surface: string,
  preferred: number,
  trial: number,
): number {
  if (!isOpaqueColor(ink)) return preferred;
  const blend = interpolateRgb(surface, ink);
  if (contrastRatio(blend(preferred), surface) >= MIN_CONTRAST) return preferred;
  if (contrastRatio(ink, surface) < MIN_CONTRAST) return preferred;
  // Leave headroom for browser rounding to eight-bit channels.
  for (let percent = Math.round(trial * 100); percent < 100; percent += 2) {
    if (contrastRatio(blend(percent / 100), surface) >= 3.05) return percent / 100;
  }
  return 1;
}

/** Label contrast over map classes and translucent tile fills. */
import {
  contrastRatio,
  findAccessibleColor,
  isOpaqueColor,
  pickLabelColor,
  type ResolvedTheme,
} from '@opendata-ai/openchart-core';
import { interpolateRgb } from 'd3-interpolate';

function paintedFill(fill: string, opacity: number, surface: string): string {
  if (isOpaqueColor(fill)) return opacity === 1 ? fill : interpolateRgb(surface, fill)(opacity);
  // D3 canonicalizes translucent hex, HSL and RGB inputs to rgba().
  const normalized = interpolateRgb(fill, fill)(1);
  const rgba = /^rgba\((\d+, \d+, \d+), (.+)\)$/.exec(normalized);
  if (!rgba) return surface;
  return interpolateRgb(surface, `rgb(${rgba[1]})`)(opacity * Number(rgba[2]));
}

/** Keep the preferred label ink when it clears normal-text contrast. */
export function labelInk(
  fill: string,
  opacity: number,
  theme: ResolvedTheme,
  preferredInk?: string,
): string {
  const surface = paintedFill(fill, opacity, theme.colors.neutral.surface);
  if (preferredInk && isOpaqueColor(preferredInk))
    return findAccessibleColor(preferredInk, surface);
  const preferred = pickLabelColor(surface, theme.isDark);
  if (contrastRatio(preferred, surface) >= 4.5) return preferred;
  if (contrastRatio('#111111', surface) >= 4.5) return '#111111';
  return contrastRatio('#000000', surface) >= 4.5 ? '#000000' : '#ffffff';
}

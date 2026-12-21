/** Range paint shared by compiled annotations and live placement previews. */
import { contrastRatio } from '@opendata-ai/openchart-core';
import { colorChannels } from '@opendata-ai/openchart-core/internal';
import {
  AUTHORED_RANGE_OPACITY,
  NEUTRAL_RANGE_OPACITY,
  NEUTRAL_RANGE_OPACITY_DARK,
} from './constants';

/** Keep the hue for label mixing even when d3-color discards zero-alpha channels. */
function channelsOf(paint: string) {
  const parsed = colorChannels(paint);
  if (parsed) return parsed;
  const css = paint.trim();
  const clearHex = /^(#[\da-f]{3})0$|^(#[\da-f]{6})00$/i.exec(css);
  if (clearHex) {
    const channels = colorChannels(clearHex[1] ?? clearHex[2]);
    return channels && { ...channels, alpha: 0 };
  }

  // Convert space-separated components and slash alpha for the legacy parser.
  const match = /^(rgb|hsl)a?\(([^()]+)\)$/i.exec(css);
  if (!match) return;
  const [r, g, b, opacity = '1'] = match[2].trim().split(/[,\s/]+/);
  const channels = colorChannels(`${match[1]}(${r},${g},${b})`);
  if (!channels) return;
  const alpha = opacity.endsWith('%') ? Number(opacity.slice(0, -1)) / 100 : Number(opacity);
  return { ...channels, alpha };
}

/** Choose the band opacity when the author has not set one explicitly. */
export function defaultRangeOpacity(fill: string, authored: boolean): number {
  if (!authored) {
    const lightInk = contrastRatio(fill, '#000') > contrastRatio(fill, '#fff');
    return lightInk ? NEUTRAL_RANGE_OPACITY_DARK : NEUTRAL_RANGE_OPACITY;
  }
  const channels = channelsOf(fill);
  if (channels) return channels.alpha < 1 ? 1 : AUTHORED_RANGE_OPACITY;
  // Other color functions can carry alpha even if only the host knows their hue.
  const css = fill.trim();
  if (css.toLowerCase() === 'transparent') return 1;
  const slash = /^\w+\([^/]+\/\s*(.+)\)$/i.exec(css);
  if (!slash) return AUTHORED_RANGE_OPACITY;
  const value = slash[1].trim();
  const opaque = value.endsWith('%') ? Number(value.slice(0, -1)) >= 100 : Number(value) >= 1;
  return opaque ? AUTHORED_RANGE_OPACITY : 1;
}

/** Mix the band's RGB into the label ink without making the text translucent. */
export function rangeLabelInk(fill: string, label: string): string {
  const band = channelsOf(fill);
  const ink = channelsOf(label);
  // A paint that only the host can resolve must still leave a readable label.
  if (!band || !ink) return label;
  const mix = (a: number, b: number) =>
    Math.max(0, Math.min(255, Math.round(0.45 * a + 0.55 * b)))
      .toString(16)
      .padStart(2, '0');
  return `#${mix(band.r, ink.r)}${mix(band.g, ink.g)}${mix(band.b, ink.b)}`;
}

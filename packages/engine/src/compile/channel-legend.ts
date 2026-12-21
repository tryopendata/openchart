/** Channel legend capabilities and layout shorthand. */

import type { Encoding, LegendConfig } from '@opendata-ai/openchart-core';

/** Only marks that encode magnitude with circles draw a size key. */
export function hasSizeKey(mark: unknown): boolean {
  return mark === 'point' || mark === 'beeswarm';
}

/**
 * Use the color channel's layout options as defaults for the figure's color key.
 * Visibility stays on each channel so hiding or requesting one key cannot affect the other.
 */
export function expandChannelLegends(spec: Record<string, unknown>): Record<string, unknown> {
  const color = (spec.encoding as Encoding | undefined)?.color;
  if (!color || typeof color !== 'object' || !('legend' in color) || !color.legend) return spec;
  const { show, ...layout } = color.legend;
  if (show === false) return spec;
  return { ...spec, legend: { ...layout, ...(spec.legend as LegendConfig | undefined) } };
}

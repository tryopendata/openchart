/** Resolve named schemes against theme ramps after chart normalization. */

import {
  canonicalSchemeName,
  DIVERGING_PALETTES,
  type ResolvedTheme,
  resolveSchemeName,
  SEQUENTIAL_PALETTES,
} from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../compiler/types';
import { THEME_SCHEME } from './spec-sugar';

/** Resolve known scheme aliases through the corresponding nonempty theme ramp. */
export function resolveThemeScheme(name: string, theme: ResolvedTheme): string[] | undefined {
  const fallback = resolveSchemeName(name);
  if (!fallback) return undefined;
  const canonical = canonicalSchemeName(name);
  const authored = Object.hasOwn(SEQUENTIAL_PALETTES, canonical)
    ? theme.colors.sequential[canonical]
    : Object.hasOwn(DIVERGING_PALETTES, canonical)
      ? theme.colors.diverging[canonical]
      : undefined;
  return authored?.length ? authored : fallback;
}

/** Replace a sugar-generated range after the effective theme is resolved. */
export function applyThemeScheme(
  chartSpec: NormalizedChartSpec,
  theme: ResolvedTheme,
): NormalizedChartSpec {
  const color = chartSpec.encoding.color;
  if (!color || !('field' in color) || !color.scale) return chartSpec;
  const metadata = Reflect.get(color.scale, THEME_SCHEME);
  if (
    !metadata ||
    typeof metadata !== 'object' ||
    !('name' in metadata) ||
    typeof metadata.name !== 'string'
  )
    return chartSpec;
  const stops = resolveThemeScheme(metadata.name, theme);
  if (!stops) return chartSpec;
  const range = 'reverse' in metadata && metadata.reverse ? [...stops].reverse() : stops;
  return {
    ...chartSpec,
    encoding: { ...chartSpec.encoding, color: { ...color, scale: { ...color.scale, range } } },
  };
}

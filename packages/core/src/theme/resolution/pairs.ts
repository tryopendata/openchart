/**
 * Records the authored light/dark pairs on a resolved theme, so the internal
 * `_tokenPairs` and `_rampPairs` fields keep the shape v9 consumers read.
 */

import type { ThemeConfig } from '../../types/spec';
import type { ResolvedTheme } from '../../types/theme';
import { sanitizeRamps } from '../ramps';
import { type AuthoredColors, isTokenPair } from './authored';
import { DERIVED_CHROME, SCALAR_COLOR_KEYS } from './roles';

function palettePairs(
  colors: AuthoredColors,
  pairs: Record<string, { light: string; dark: string }>,
) {
  for (const field of ['categorical', 'categoricalFill'] as const) {
    // Fills inherit the stroke pairs when only strokes were authored.
    const palette = colors[field] ?? (field === 'categoricalFill' ? colors.categorical : undefined);
    palette?.forEach((value, index) => {
      if (typeof value === 'object') pairs[`colors.${field}.${index}`] = value;
    });
  }
}

/** Authored pairs keyed by dotted path, or undefined when there are none. */
export function collectTokenPairs(
  config: ThemeConfig,
): Record<string, { light: string; dark: string }> | undefined {
  const pairs: Record<string, { light: string; dark: string }> = {};
  if (config.colors && !Array.isArray(config.colors)) {
    palettePairs(config.colors, pairs);
    for (const field of SCALAR_COLOR_KEYS) {
      const value = config.colors[field];
      if (isTokenPair(value)) pairs[`colors.${field}`] = value;
    }
  }
  if (isTokenPair(config.rule?.color)) pairs['rule.color'] = config.rule.color;
  for (const element of ['eyebrow', ...DERIVED_CHROME] as const) {
    const color = config.chrome?.[element]?.color;
    if (isTokenPair(color)) pairs[`chrome.${element}.color`] = color;
  }
  return Object.keys(pairs).length > 0 ? pairs : undefined;
}

/** Authored continuous palette pairs, indexed by ramp name and stop. */
export function collectRampPairs(config: ThemeConfig): ResolvedTheme['_rampPairs'] {
  if (!config.colors || Array.isArray(config.colors)) return undefined;
  const result: NonNullable<ResolvedTheme['_rampPairs']> = {};
  for (const kind of ['sequential', 'diverging'] as const) {
    const ramps = config.colors[kind];
    if (ramps && typeof ramps === 'object') {
      result[kind] = Object.fromEntries(
        Object.entries(sanitizeRamps(kind, ramps, false)).map(([name, stops]) => [
          name,
          stops.map((stop) => (typeof stop === 'string' ? undefined : stop)),
        ]),
      );
    }
  }
  return Object.keys(result).length ? result : undefined;
}

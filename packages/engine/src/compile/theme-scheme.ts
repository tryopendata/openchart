import {
  DIVERGING_PALETTES,
  type ResolvedTheme,
  resolveSchemeName,
  SEQUENTIAL_PALETTES,
} from '@opendata-ai/openchart-core';

/** Resolve known scheme aliases through the corresponding theme ramp. */
export function resolveThemeScheme(name: string, theme: ResolvedTheme): string[] | undefined {
  const fallback = resolveSchemeName(name);
  if (!fallback) return undefined;
  for (const kind of ['sequential', 'diverging'] as const) {
    const builtins = kind === 'sequential' ? SEQUENTIAL_PALETTES : DIVERGING_PALETTES;
    const entry = Object.entries(builtins).find(([, stops]) => stops === fallback);
    if (entry) return theme.colors[kind][entry[0]] ?? fallback;
  }
  return fallback;
}

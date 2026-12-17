/** The explicit appearance a mount receives: nearest provider composed under the component. */
import type { DarkMode, ThemeConfig } from '@opendata-ai/openchart-core';
import { type AppearanceOptions, composeMountTheme } from '@opendata-ai/openchart-vanilla';
import { useMemo } from 'react';
import { useVizDarkMode, useVizTheme } from '../ThemeContext';

/**
 * Composes the provider and component themes with vanilla's checked composition, so a
 * malformed leaf in either source falls back to the next valid value and keeps its issue
 * path. A component's dark mode wins over the provider's.
 */
export function useMountAppearance(theme?: ThemeConfig, darkMode?: DarkMode): AppearanceOptions {
  const providerTheme = useVizTheme();
  const providerDarkMode = useVizDarkMode();
  // The composed object carries its issue record by identity; pass it on intact.
  const composed = useMemo(() => composeMountTheme(providerTheme, theme), [providerTheme, theme]);
  return { theme: composed, darkMode: darkMode ?? providerDarkMode };
}

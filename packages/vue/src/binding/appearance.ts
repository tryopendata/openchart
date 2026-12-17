/**
 * Explicit appearance for a mount: the nearest VizThemeProvider composed with the
 * component's own theme and dark mode.
 */
import type { DarkMode, ThemeConfig } from '@opendata-ai/openchart-core';
import { type AppearanceOptions, composeMountTheme } from '@opendata-ai/openchart-vanilla';
import { inject } from 'vue';
import { VizDarkModeKey, VizThemeKey } from '../context';

/** The appearance a component or composable sets locally. */
export interface LocalAppearance {
  theme?: ThemeConfig;
  darkMode?: DarkMode;
}

/**
 * Returns a reader for the composed appearance. Call it during setup, where the provider is
 * injectable. The provider and local themes are checked separately and merged per leaf, so
 * a malformed leaf on either side falls back to the next valid value and its diagnostic
 * keeps a `/provider/theme` or `/component/theme` path. A local dark mode wins.
 */
export function useMountAppearance(local: () => LocalAppearance): () => AppearanceOptions {
  const providerTheme = inject(VizThemeKey, undefined);
  const providerDarkMode = inject(VizDarkModeKey, undefined);
  return () => {
    const { theme, darkMode } = local();
    return {
      theme: composeMountTheme(providerTheme?.value, theme),
      darkMode: darkMode ?? providerDarkMode?.value,
    };
  };
}

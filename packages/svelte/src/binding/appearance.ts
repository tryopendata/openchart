/**
 * The explicit appearance a mount receives: the nearest VizThemeProvider's theme and dark
 * mode composed with the component's own props. The local theme wins per leaf and a local
 * dark mode wins outright. Each source is checked separately, so a malformed leaf falls
 * back to the next valid value and its diagnostic keeps the source's path.
 */

import type { DarkMode, ThemeConfig } from '@opendata-ai/openchart-core';
import { type AppearanceOptions, composeMountTheme } from '@opendata-ai/openchart-vanilla';
import { getVizDarkMode, getVizTheme } from '../context.js';

/** Theme and dark mode supplied directly to a component or hook. */
export interface LocalAppearance {
  theme?: ThemeConfig;
  darkMode?: DarkMode;
}

/**
 * Reads the provider context once, during component initialisation, and returns a reader
 * that composes the current provider values with local ones. Call the reader inside an
 * effect so provider changes are tracked.
 */
export function providedAppearance(): (local: LocalAppearance) => AppearanceOptions {
  const providerTheme = getVizTheme();
  const providerDarkMode = getVizDarkMode();
  return (local) => ({
    theme: composeMountTheme(providerTheme?.(), local.theme),
    darkMode: local.darkMode ?? providerDarkMode?.(),
  });
}

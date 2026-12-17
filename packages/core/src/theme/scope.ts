/**
 * The common entry for resolving one theme scope from checked sources.
 */

import type { HostThemeDefaults } from '../styles/host-roles';
import type { ThemeConfig } from '../types/spec';
import type { ResolvedTheme } from '../types/theme';
import { mergeThemeConfig } from './merge';
import { resolveSources, scopeSources } from './resolution/pipeline';

/** Checked inputs for one theme scope. */
export interface ThemeScope {
  /** The spec's theme (for layers, the theme that owns shared chrome). */
  specTheme?: ThemeConfig;
  /** Option, provider or component theme; wins over the spec per leaf. */
  theme?: ThemeConfig;
  /** Concrete publisher defaults for the selected mode, below the spec. */
  hostTheme?: HostThemeDefaults;
  darkMode?: boolean;
  /** Top-level spec locale; wins over any theme locale. */
  locale?: string;
}

/**
 * Resolve one scope from low to high priority: built-in defaults for the mode,
 * host defaults, the spec theme, the option theme, then the spec locale. The
 * mode resolves once, so host values are used as given and authored pairs
 * select their half for the mode. Inputs are never modified.
 *
 * @throws {Error} When a chrome element is a bare string, the form v9 removed.
 */
export function resolveThemeScope({
  specTheme,
  theme,
  hostTheme,
  darkMode,
  locale,
}: ThemeScope): ResolvedTheme {
  const config = mergeThemeConfig(specTheme, theme);
  const authored = locale === undefined ? config : mergeThemeConfig(config, { locale });
  return resolveSources(scopeSources(authored, hostTheme), darkMode ? 'dark' : 'light', true);
}

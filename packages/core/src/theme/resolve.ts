/**
 * Theme resolver: deep-merges authored overrides onto a base theme.
 *
 * Produces a ResolvedTheme where every property is guaranteed to have a
 * value, so the engine never needs null checks on theme properties. A dark
 * authored canvas adapts default chrome and annotation ink without darkMode.
 * The work happens in `resolution/`, shared with `adaptTheme` and
 * `resolveThemeScope`.
 */

import type { ThemeConfig } from '../types/spec';
import type { ResolvedTheme, ThemeBase } from '../types/theme';
import { DEFAULT_THEME } from './defaults';
import { resolveSources, scopeSources } from './resolution/pipeline';

/**
 * Resolve a theme by deep-merging authored overrides onto a base theme.
 *
 * Authored chrome sizes beat general font sizes, light/dark pairs resolve to
 * their light half, and an authored stroke palette also supplies the fills
 * unless a fill palette is authored too.
 *
 * @param userTheme - Optional partial theme overrides from the spec.
 * @param base - Base theme to merge onto. Defaults to DEFAULT_THEME.
 * @throws {Error} When a chrome element is a bare string, the form v9 removed.
 */
export function resolveTheme(
  userTheme?: ThemeConfig,
  base: ThemeBase = DEFAULT_THEME,
): ResolvedTheme {
  return resolveSources(scopeSources(userTheme, undefined, base), 'light', true);
}

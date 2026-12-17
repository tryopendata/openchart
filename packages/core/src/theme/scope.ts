import type { HostThemeDefaults } from '../styles/host-roles';
import type { ThemeConfig } from '../types/spec';
import type { ResolvedTheme } from '../types/theme';
import { adaptTheme } from './dark-mode';
import { mergeThemeConfig } from './merge';
import { resolveTheme } from './resolve';

export interface ThemeScope {
  specTheme?: ThemeConfig;
  theme?: ThemeConfig;
  hostTheme?: HostThemeDefaults;
  darkMode?: boolean;
  locale?: string;
}

/** Resolve a single checked scope from low to high source priority. */
export function resolveThemeScope({
  specTheme,
  theme,
  hostTheme,
  darkMode,
  locale,
}: ThemeScope): ResolvedTheme {
  const config = mergeThemeConfig(specTheme, theme);
  const fontSize = hostTheme?.['--oc-title-size'];
  const scoped =
    fontSize !== undefined && config?.fonts?.sizes?.title === undefined
      ? mergeThemeConfig({ chrome: { title: { fontSize } } }, config)
      : config;
  const resolved = resolveTheme(
    locale === undefined ? scoped : mergeThemeConfig(scoped, { locale }),
  );
  return darkMode ? adaptTheme(resolved) : resolved;
}

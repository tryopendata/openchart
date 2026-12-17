/**
 * The one theme resolution: built-in or custom base, adapted for the mode,
 * then host defaults, then the merged authored configuration, then
 * specificity, then roles derived from the final values. Every resolved theme
 * remembers its sources, so adapting it to dark mode rebuilds from them
 * instead of adapting resolved values a second time.
 */

import { CATEGORICAL_FILL_PALETTE_DARK, CATEGORICAL_PALETTE_DARK } from '../../colors/palettes';
import type { ThemeConfig } from '../../types/spec';
import type { ResolvedTheme, ThemeBase } from '../../types/theme';
import { DEFAULT_THEME } from '../defaults';
import { mergeThemeObjects } from '../merge';
import { authoredColors, authoredLayer, selectToken } from './authored';
import { deriveRoles } from './derive';
import { applyHostLayer, type HostLayer, hostLayer } from './host';
import {
  CHROME_GENERAL_SIZE,
  COLOR_ROLES,
  DERIVED_CHROME,
  SCALAR_COLOR_KEYS,
  type ThemeMode,
} from './roles';

/** Everything a resolved theme is built from. */
export interface ThemeSources {
  /** Authored configuration, already merged from spec, options and locale. */
  authored: ThemeConfig | undefined;
  base: ThemeBase;
  host: HostLayer;
}

const recordedSources = /* @__PURE__ */ new WeakMap<
  ResolvedTheme,
  ThemeSources & { mode: ThemeMode }
>();

/** The sources a theme was resolved from, when it came from this module unchanged. */
export function sourcesOf(theme: ResolvedTheme) {
  return recordedSources.get(theme);
}

/**
 * Swap base values still at their light defaults for the dark defaults.
 * Palettes compare by identity, as v9 did, so a copied palette counts as authored.
 */
export function darkBase(base: ThemeBase): ThemeBase {
  const light = DEFAULT_THEME.colors;
  const colors = { ...base.colors };
  for (const key of SCALAR_COLOR_KEYS) {
    const role = COLOR_ROLES[key];
    if (role?.kind === 'swap' && colors[key] === light[key]) colors[key] = role.dark;
  }
  if (colors.categorical === light.categorical) colors.categorical = [...CATEGORICAL_PALETTE_DARK];
  if (colors.categoricalFill === light.categoricalFill)
    colors.categoricalFill = [...CATEGORICAL_FILL_PALETTE_DARK];
  if (colors.sequential.blue === light.sequential.blue) {
    colors.sequential = {
      ...colors.sequential,
      blue: ['#d4e9f5', '#afd6ee', '#84bbdb', '#5095be', '#367da9', '#1d6591'],
    };
  }
  const chrome = base.chrome;
  if (chrome.eyebrow.color === DEFAULT_THEME.chrome.eyebrow.color) {
    return {
      ...base,
      colors,
      chrome: { ...chrome, eyebrow: { ...chrome.eyebrow, color: '#06b6d4' } },
    };
  }
  return { ...base, colors };
}

type SizeLayer = {
  chrome?: Record<string, { fontSize?: number } | undefined>;
  fonts?: { sizes?: Record<string, number | undefined> };
};

/** Each chrome size from the highest source that sets it, specific before general. */
function resolveChromeSizes(theme: ThemeBase, layers: readonly unknown[]): ThemeBase {
  const chrome = { ...theme.chrome };
  for (const element of DERIVED_CHROME) {
    const general = CHROME_GENERAL_SIZE[element];
    let fontSize = theme.fonts.sizes[general];
    for (const layer of layers as (SizeLayer | undefined)[]) {
      const size = layer?.chrome?.[element]?.fontSize ?? layer?.fonts?.sizes?.[general];
      if (size !== undefined) {
        fontSize = size;
        break;
      }
    }
    chrome[element] = { ...chrome[element], fontSize };
  }
  return { ...theme, chrome };
}

/**
 * Resolve a set of sources for one mode. Inputs are never modified.
 *
 * @param warn - Report malformed authored ramps; repeat resolutions of the same sources pass false.
 * @throws {Error} When a chrome element is a bare string, the form v9 removed.
 */
export function resolveSources(
  sources: ThemeSources,
  mode: ThemeMode,
  warn: boolean,
): ResolvedTheme {
  const { authored, base, host } = sources;
  const colors = authoredColors(authored);
  const hosted = applyHostLayer(mode === 'dark' ? darkBase(base) : base, host);
  const hostText = (host.tree.colors as { text?: string } | undefined)?.text;
  const ruleInk =
    (colors.text && selectToken(colors.text, mode)) ?? hostText ?? DEFAULT_THEME.colors.text;
  const merged = authored
    ? mergeThemeObjects(hosted, authoredLayer(authored, base, { mode, warn, ruleInk }))
    : { ...hosted };
  const sized = resolveChromeSizes(merged, [authored, host.tree]);
  // A publisher's general family applies to headlines too. Add the display
  // face only when both the title and the body still use built-in defaults.
  if (
    !sized.chrome.title.fontFamily &&
    !authored?.fonts?.family &&
    !(host.tree.fonts as { family?: string } | undefined)?.family &&
    base.fonts.family === DEFAULT_THEME.fonts.family
  ) {
    sized.chrome.title = {
      ...sized.chrome.title,
      fontFamily: `"Schibsted Grotesk Variable", "Schibsted Grotesk", ${sized.fonts.family}`,
    };
  }
  const theme = deriveRoles(sized, {
    mode,
    authored,
    host,
    lightBackground: colors.background
      ? selectToken(colors.background, 'light')
      : base.colors.background,
    lightText: colors.text ? selectToken(colors.text, 'light') : base.colors.text,
  });
  recordedSources.set(theme, { ...sources, mode });
  return theme;
}

/** Build the sources for a scope; the host snapshot must already be checked. */
export function scopeSources(
  authored: ThemeConfig | undefined,
  host: Parameters<typeof hostLayer>[0],
  base: ThemeBase = DEFAULT_THEME,
): ThemeSources {
  return { authored, base, host: hostLayer(host) };
}

/**
 * Adapt a theme this module did not produce, or one a caller copied, from its
 * values. Authored leaves (`_authored`) keep their dark half or their value;
 * other leaves still at a light default take the dark default.
 */
export function adaptResolvedValues(theme: ResolvedTheme): ResolvedTheme {
  const authored = theme._authored;
  const adapted = darkBase(theme);
  const merged = authored
    ? mergeThemeObjects(
        adapted,
        authoredLayer(authored, theme, { mode: 'dark', warn: false, ruleInk: theme.colors.text }),
      )
    : adapted;
  return deriveRoles(merged, {
    mode: 'dark',
    authored,
    host: { tree: {} },
    lightBackground: theme.colors.background,
    lightText: theme.colors.text,
  });
}

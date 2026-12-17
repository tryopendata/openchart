/**
 * Derives the roles that depend on other final values: background paint for
 * the mode, chrome and annotation ink, the neutral ramp, knockout surfaces and
 * the editorial rule. Runs once per resolution, after every source and the
 * mode are settled, and never overrides a leaf a source supplied.
 */

import { deriveNeutralRamp } from '../../colors/neutral';
import { ACHROMATIC_RAMP } from '../../colors/palettes';
import { cssTokenDefault } from '../../styles/token-definitions';
import type { ThemeConfig } from '../../types/spec';
import type { ResolvedTheme, ThemeBase } from '../../types/theme';
import { DEFAULT_THEME } from '../defaults';
import { authoredColors, isTokenPair } from './authored';
import { type HostLayer, hasLeaf } from './host';
import { collectRampPairs, collectTokenPairs } from './pairs';
import {
  COLOR_ROLES,
  DERIVED_CHROME,
  EYEBROW_DARK,
  SCALAR_COLOR_KEYS,
  type ThemeMode,
} from './roles';
import { darkPaint, effectiveSurface, isDarkCanvas } from './surface';

/** What the derivation needs to know about the sources behind a merged theme. */
export interface DeriveContext {
  mode: ThemeMode;
  /** The merged authored configuration, the provenance of authored leaves. */
  authored: ThemeConfig | undefined;
  host: HostLayer;
  /** The background as it resolves in light mode; a dark one is an authored dark canvas. */
  lightBackground: string;
  /** The text color as it resolves in light mode. */
  lightText: string;
}

type Explicit = (path: readonly (string | number)[]) => boolean;

/** Blend a hex color toward mid-gray to stand in for opacity. */
function muteInk(hex: string, opacity: number): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return hex;
  const mix = (offset: number) =>
    Math.round(parseInt(match[1].slice(offset, offset + 2), 16) * opacity + 128 * (1 - opacity))
      .toString(16)
      .padStart(2, '0');
  return `#${mix(0)}${mix(2)}${mix(4)}`;
}

function chromeInk(
  theme: ThemeBase,
  explicit: Explicit,
  mode: ThemeMode,
  darkCanvas: boolean,
  lightText: string,
) {
  const chrome = { ...theme.chrome };
  const text = theme.colors.text;
  for (const element of DERIVED_CHROME) {
    const current = chrome[element];
    if (explicit(['chrome', element, 'color'])) continue;
    const followsText = element === 'title' && current.color === lightText;
    if (!followsText && current.color !== DEFAULT_THEME.chrome[element].color) continue;
    // The eyebrow keeps its accent tint; the rest follow the canvas or mode.
    const strength = element === 'title' ? 1 : element === 'subtitle' ? 0.7 : 0.5;
    if (darkCanvas)
      chrome[element] = { ...current, color: strength === 1 ? text : muteInk(text, strength) };
    else if (element === 'title' && explicit(['colors', 'text']))
      chrome[element] = { ...current, color: text };
    else if (mode === 'dark')
      chrome[element] = { ...current, color: strength === 1 ? text : ACHROMATIC_RAMP.fgMuted };
  }
  return chrome;
}

/** A dark authored canvas swaps the unauthored eyebrow for its dark ink, as dark mode does. */
function eyebrowInk(chrome: ThemeBase['chrome'], explicit: Explicit, darkCanvas: boolean) {
  const { eyebrow } = chrome;
  if (!darkCanvas || explicit(['chrome', 'eyebrow', 'color'])) return chrome;
  if (eyebrow.color !== DEFAULT_THEME.chrome.eyebrow.color) return chrome;
  return { ...chrome, eyebrow: { ...eyebrow, color: EYEBROW_DARK } };
}

function inkColors(
  colors: ThemeBase['colors'],
  explicit: Explicit,
  mode: ThemeMode,
  darkCanvas: boolean,
) {
  const result = { ...colors };
  for (const key of SCALAR_COLOR_KEYS) {
    const role = COLOR_ROLES[key];
    if (role?.kind !== 'ink' || explicit(['colors', key])) continue;
    if (mode === 'dark') result[key] = role.dark;
    else if (darkCanvas)
      result[key] =
        role.canvas ??
        cssTokenDefault(`--oc-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, 'dark');
  }
  return result;
}

function ruleInk(theme: ThemeBase, ctx: DeriveContext): ThemeBase['rule'] {
  const rule = theme.rule;
  if (!rule || ctx.mode === 'light' || ctx.authored?.rule?.color !== undefined) return rule;
  // A rule colored from the text ink follows the text into dark mode.
  return rule.color === ctx.lightText ? { ...rule, color: theme.colors.text } : rule;
}

function validSequential(colors: ThemeBase['colors']): string {
  const { sequential, defaultSequential } = colors;
  return typeof defaultSequential === 'string' && Object.hasOwn(sequential, defaultSequential)
    ? defaultSequential
    : (Object.keys(sequential)[0] ?? '');
}

/** Finish a merged theme for its mode from final values. Inputs are never modified. */
export function deriveRoles(merged: ThemeBase, ctx: DeriveContext): ResolvedTheme {
  const explicit: Explicit = (path) => hasLeaf(ctx.authored, path) || hasLeaf(ctx.host.tree, path);
  const darkCanvas = isDarkCanvas(ctx.lightBackground);
  const dark = ctx.mode === 'dark';
  const authoredBackground = authoredColors(ctx.authored).background;
  const background =
    dark && !isTokenPair(authoredBackground)
      ? darkPaint(merged.colors.background)
      : merged.colors.background;
  const colors = inkColors({ ...merged.colors, background }, explicit, ctx.mode, darkCanvas);
  const neutral = deriveNeutralRamp(
    colors.text,
    effectiveSurface(background, ctx.host.surface),
    dark || darkCanvas,
  );
  for (const key of ['annotationMarkerFill', 'annotationPlate'] as const)
    if (!explicit(['colors', key])) colors[key] = neutral.surface;
  const theme = { ...merged, colors };
  const rampPairs = ctx.authored ? collectRampPairs(ctx.authored) : undefined;
  return {
    ...theme,
    _authored: ctx.authored,
    colors: { ...colors, neutral, defaultSequential: validSequential(colors) },
    chrome: eyebrowInk(
      chromeInk(theme, explicit, ctx.mode, darkCanvas, ctx.lightText),
      explicit,
      darkCanvas,
    ),
    rule: ruleInk(theme, ctx),
    isDark: dark || darkCanvas,
    _tokenPairs: ctx.authored ? collectTokenPairs(ctx.authored) : undefined,
    ...(rampPairs ? { _rampPairs: rampPairs } : {}),
  };
}

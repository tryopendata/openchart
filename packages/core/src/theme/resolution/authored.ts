/**
 * Turns one merged authored theme into a partial resolved theme for a mode:
 * light/dark pairs select the mode's half, plain values pass through, arrays
 * replace whole, and an authored stroke palette supplies the fills unless a
 * fill palette was authored too.
 */

import { matchLocale } from '../../locale/supported';
import type { ChromeThemeOverride, ThemeConfig } from '../../types/spec';
import type { ChromeDefaults, ThemeBase, TokenValue } from '../../types/theme';
import { isRampStop, sanitizeRamps } from '../ramps';
import { isRecord } from '../validation/shape';
import { SCALAR_COLOR_KEYS, SPACING_KEYS, type ThemeMode } from './roles';

/** Authored colors in object form, after the `colors: [...]` shorthand is expanded. */
export type AuthoredColors = Exclude<NonNullable<ThemeConfig['colors']>, string[]>;

/** Pick the half of a token for the mode; a plain string serves both. */
export function selectToken(value: TokenValue, mode: ThemeMode): string {
  return typeof value === 'string' ? value : (value[mode] ?? value.light);
}

/** True for an authored `{ light, dark }` pair. */
export function isTokenPair(value: unknown): value is { light: string; dark: string } {
  return typeof value === 'object' && value !== null && 'light' in value;
}

/** The authored colors object, with the palette shorthand expanded. */
export function authoredColors(config: ThemeConfig | undefined): AuthoredColors {
  if (!config?.colors) return {};
  return Array.isArray(config.colors) ? { categorical: config.colors } : config.colors;
}

type Fields = Record<string, unknown>;

/** True for a palette resolution can use whole: a non-empty array of colors or full pairs, with no holes. */
function isUsablePalette(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0 && Array.from(value).every(isRampStop);
}

/**
 * A copy of `value` with `key` set to `field`, or `value` itself when unchanged.
 * Resolution reads an undefined leaf as absent.
 */
function withField<T extends object>(value: T, key: string, field: unknown): T {
  return (value as Fields)[key] === field ? value : ({ ...value, [key]: field } as T);
}

/** An object whose `color` leaf is dropped unless it is a color or a full pair. */
function withUsableColor<T extends object>(value: T): T {
  const { color } = value as Fields;
  return color === undefined || isRampStop(color) ? value : withField(value, 'color', undefined);
}

const SCALAR_COLORS: ReadonlySet<string> = /* @__PURE__ */ new Set(SCALAR_COLOR_KEYS);

function usableColors(colors: unknown): unknown {
  if (Array.isArray(colors)) return isUsablePalette(colors) ? colors : undefined;
  if (!isRecord(colors)) return undefined;
  let result = colors;
  for (const [key, value] of Object.entries(colors)) {
    if (value === undefined) continue;
    const palette = key === 'categorical' || key === 'categoricalFill';
    // Ramps and defaultSequential keep their own fallback in colorsLayer.
    if (palette ? !isUsablePalette(value) : SCALAR_COLORS.has(key) && !isRampStop(value))
      result = withField(result, key, undefined);
  }
  return result;
}

function usableChrome(chrome: Fields): Fields {
  let result = chrome;
  for (const [element, style] of Object.entries(chrome)) {
    // A bare string stays, so chromeLayer still rejects the form v9 removed.
    if (typeof style === 'string' || style === undefined) continue;
    result = withField(result, element, isRecord(style) ? withUsableColor(style) : undefined);
  }
  return result;
}

/**
 * The authored configuration without the leaves resolution cannot use, so a
 * malformed direct override falls back to the next lower source exactly like
 * an omitted one and never counts as authored. A color must be a string or a
 * full `{ light, dark }` pair, a palette is used whole or not at all (as the
 * checked path decides), a chrome element must be an object and a rule an
 * object or null. Ramps keep their own per-stop fallback, and a bare chrome
 * string is left for `authoredLayer` to reject. Returns the input itself when
 * nothing is dropped, and never modifies it.
 */
export function usableAuthored<T extends ThemeConfig | undefined>(config: T): T {
  if (!isRecord(config)) return config;
  let result = config;
  if (config.colors !== undefined)
    result = withField(result, 'colors', usableColors(config.colors));
  if (isRecord(config.chrome)) result = withField(result, 'chrome', usableChrome(config.chrome));
  const { rule } = config;
  if (rule !== undefined && rule !== null)
    result = withField(result, 'rule', isRecord(rule) ? withUsableColor(rule) : undefined);
  return result;
}

function selectRamps(
  kind: 'sequential' | 'diverging',
  authored: Record<string, unknown>,
  mode: ThemeMode,
  warn: boolean,
): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(sanitizeRamps(kind, authored, warn)).map(([name, stops]) => [
      name,
      stops.map((stop) => selectToken(stop, mode)),
    ]),
  );
}

function colorsLayer(config: ThemeConfig, mode: ThemeMode, warn: boolean) {
  const authored = authoredColors(config);
  const colors: Partial<ThemeBase['colors']> = {};
  if (typeof authored.defaultSequential === 'string')
    colors.defaultSequential = authored.defaultSequential;
  if (authored.categorical)
    colors.categorical = authored.categorical.map((c) => selectToken(c, mode));
  if (authored.categoricalFill)
    colors.categoricalFill = authored.categoricalFill.map((c) => selectToken(c, mode));
  for (const kind of ['sequential', 'diverging'] as const) {
    const ramps = authored[kind];
    if (ramps && typeof ramps === 'object') colors[kind] = selectRamps(kind, ramps, mode, warn);
  }
  for (const key of SCALAR_COLOR_KEYS) {
    const value = authored[key];
    if (value != null) colors[key] = selectToken(value, mode);
  }
  // An authored stroke palette never leaves bars on the built-in or host fills.
  if (colors.categorical && !colors.categoricalFill) colors.categoricalFill = colors.categorical;
  return colors as ThemeBase['colors'];
}

function fontsLayer(fonts: NonNullable<ThemeConfig['fonts']>): ThemeBase['fonts'] {
  const layer: Partial<ThemeBase['fonts']> = {};
  if (fonts.family) layer.family = fonts.family;
  if (fonts.mono) layer.mono = fonts.mono;
  if (fonts.sizes) layer.sizes = fonts.sizes as ThemeBase['fonts']['sizes'];
  if (fonts.weights) layer.weights = fonts.weights as ThemeBase['fonts']['weights'];
  return layer as ThemeBase['fonts'];
}

function spacingLayer(spacing: NonNullable<ThemeConfig['spacing']>): ThemeBase['spacing'] {
  const layer: Partial<ThemeBase['spacing']> = {};
  for (const key of SPACING_KEYS) if (spacing[key] !== undefined) layer[key] = spacing[key];
  return layer as ThemeBase['spacing'];
}

/** @throws {Error} When a chrome element is a bare string, the form v9 removed. */
function chromeLayer(chrome: NonNullable<ThemeConfig['chrome']>, mode: ThemeMode) {
  const layer: Record<string, Partial<ChromeDefaults>> = {};
  for (const [element, value] of Object.entries(chrome)) {
    if (value === undefined) continue;
    if (typeof value === 'string')
      throw new Error('theme.chrome string colors were removed in v9; use { color }.');
    const override: Partial<ChromeDefaults> = {};
    const { color, fontSize, fontWeight, letterSpacing, lineHeight, fontFamily, align, prefix } =
      value as ChromeThemeOverride;
    if (color !== undefined) override.color = selectToken(color, mode);
    if (fontSize !== undefined) override.fontSize = fontSize;
    if (fontWeight !== undefined) override.fontWeight = fontWeight;
    if (letterSpacing !== undefined) override.letterSpacing = letterSpacing;
    if (lineHeight !== undefined) override.lineHeight = lineHeight;
    if (fontFamily !== undefined) override.fontFamily = fontFamily;
    if (align !== undefined) override.align = align;
    if (prefix !== undefined) override.prefix = prefix;
    layer[element] = override;
  }
  return layer as unknown as ThemeBase['chrome'];
}

/** Options for one authored layer. */
export interface AuthoredLayerOptions {
  mode: ThemeMode;
  /** Report malformed ramps through `console.warn`; only the first resolution of a source warns. */
  warn: boolean;
  /** The ink a rule takes when neither the author nor the base gave it a color. */
  ruleInk: string;
}

/**
 * Build the partial theme one authored configuration contributes for a mode.
 *
 * @throws {Error} When a chrome element is a bare string, the form v9 removed.
 */
export function authoredLayer(
  config: ThemeConfig,
  base: ThemeBase,
  { mode, warn, ruleInk }: AuthoredLayerOptions,
): Partial<ThemeBase> {
  const layer: Partial<ThemeBase> = {};
  if (config.locale !== undefined) layer.locale = matchLocale(config.locale) ?? 'en-US';
  if (config.logo !== undefined) layer.logo = config.logo;
  if (config.colors) layer.colors = colorsLayer(config, mode, warn);
  if (config.fonts) layer.fonts = fontsLayer(config.fonts);
  if (config.spacing) layer.spacing = spacingLayer(config.spacing);
  if (config.borderRadius !== undefined) layer.borderRadius = config.borderRadius;
  if (config.chrome) layer.chrome = chromeLayer(config.chrome, mode);
  if (config.rule) {
    const { color, width, thickness } = config.rule;
    layer.rule = {
      color: color === undefined ? (base.rule?.color ?? ruleInk) : selectToken(color, mode),
      width: width ?? base.rule?.width ?? 40,
      thickness: thickness ?? base.rule?.thickness ?? 3,
    };
  }
  if (config.rule === null) layer.rule = null;
  if (config.seriesStrategy) layer.seriesStrategy = config.seriesStrategy;
  return layer;
}

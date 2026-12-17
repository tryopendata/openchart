/**
 * The six categorical slots pair strokes with fills in each mode.
 * Store sRGB values so browser, canvas and headless scales use the same ink.
 * See check-publication.mjs for the contrast and color-vision checks.
 */

// ---------------------------------------------------------------------------
// Achromatic ramp (zinc-based, dark-mode canonical)
// ---------------------------------------------------------------------------

/**
 * Achromatic surface and supporting-series ramp. Values are the canonical
 * dark-mode tokens; light-mode equivalents are derived per token in
 * `theme/dark-mode.ts` and the CSS partials, not mirrored here.
 */
export const ACHROMATIC_RAMP = {
  fg: '#f7f8f8', // primary text
  fg2: '#d0d6e0', // body text
  fgMuted: '#a1a1aa', // secondary series (zinc-400)
  fgSubtle: '#71717a', // tertiary series (zinc-500)
  fgFaint: '#52525b', // quaternary series (zinc-600)
  secondary: '#27272a', // hover / raised surface
  card: '#111113', // card surface
  bg: '#09090b', // canvas
} as const;

// ---------------------------------------------------------------------------
// Categorical
// ---------------------------------------------------------------------------

/** Light strokes. Adjacent hues, including the wrap, differ by at least 80 degrees. */
export const CATEGORICAL_PALETTE = [
  '#0066a7',
  '#9b6d1d',
  '#0b4c39',
  '#83628d',
  '#4d5c1d',
  '#6e1957',
] as const;

/** Light fills in the same order as the strokes. */
export const CATEGORICAL_FILL_PALETTE = [
  '#2278ae',
  '#b08652',
  '#06593f',
  '#987e9c',
  '#5a6725',
  '#6c345b',
] as const;

/** Dark strokes. */
export const CATEGORICAL_PALETTE_DARK = [
  '#75c2f2',
  '#fecf7e',
  '#1f9a7c',
  '#f8d6fa',
  '#9bb272',
  '#af639d',
] as const;

/** Dark fills. */
export const CATEGORICAL_FILL_PALETTE_DARK = [
  '#67b6e7',
  '#fcc48e',
  '#449171',
  '#eacff5',
  '#9aa35d',
  '#a16691',
] as const;

/** Additional slots after the first six on light surfaces. */
export const CATEGORICAL_EXTENDED_PALETTE = [
  '#6e9b82',
  '#3c1982',
  '#cd8219',
  '#8769e6',
  '#372d05',
  '#d71e5f',
] as const;

/**
 * Measured OKLCH hue (deg) of each {@link CATEGORICAL_PALETTE} slot, in slot
 * order. Exported so the adjacency test can assert the ordering rule without
 * re-deriving OKLCH from the hexes.
 */
export const CATEGORICAL_HUES = [246.8, 76.2, 167.9, 318.2, 121.5, 341.1] as const;

/** Measured OKLCH lightness of each {@link CATEGORICAL_PALETTE} slot. */
export const CATEGORICAL_LIGHTNESS = [0.496, 0.569, 0.372, 0.545, 0.448, 0.379] as const;

export type CategoricalPalette = typeof CATEGORICAL_PALETTE;

// ---------------------------------------------------------------------------
// Sequential
// ---------------------------------------------------------------------------

/** Sequential palette definition: an array of color stops from light to dark. */
export interface SequentialPalette {
  readonly name: string;
  readonly stops: readonly string[];
}

export const SEQUENTIAL_BLUE: SequentialPalette = {
  name: 'blue',
  stops: ['#e2eff5', '#b7d8ea', '#84bbd9', '#509bc5', '#2176a9', '#08456e'],
} as const;

/**
 * Dark-mode stops for the built-in blue ramp, light to dark like the light
 * ramp. Dark themes use them while the blue ramp is still the built-in one.
 */
export const SEQUENTIAL_BLUE_DARK_STOPS = [
  '#d4e9f5',
  '#afd6ee',
  '#84bbdb',
  '#5095be',
  '#367da9',
  '#1d6591',
] as const;

export const SEQUENTIAL_GREEN: SequentialPalette = {
  name: 'green',
  stops: ['#e5f5e0', '#c7e9c0', '#a1d99b', '#74c476', '#31a354', '#006d2c'],
} as const;

export const SEQUENTIAL_ORANGE: SequentialPalette = {
  name: 'orange',
  stops: ['#fee6ce', '#fdd0a2', '#fdae6b', '#fd8d3c', '#e6550d', '#a63603'],
} as const;

export const SEQUENTIAL_PURPLE: SequentialPalette = {
  name: 'purple',
  stops: ['#efedf5', '#dadaeb', '#bcbddc', '#9e9ac8', '#756bb1', '#54278f'],
} as const;

export const SEQUENTIAL_TEAL: SequentialPalette = {
  name: 'teal',
  stops: ['#06b6d4', '#05a3be', '#0490a8', '#037d92', '#026a7c', '#015766', '#004450'],
} as const;

/** All sequential palettes keyed by name. */
export const SEQUENTIAL_PALETTES: Record<string, string[]> = /* @__PURE__ */ (() => ({
  blue: [...SEQUENTIAL_BLUE.stops],
  green: [...SEQUENTIAL_GREEN.stops],
  orange: [...SEQUENTIAL_ORANGE.stops],
  purple: [...SEQUENTIAL_PURPLE.stops],
  teal: [...SEQUENTIAL_TEAL.stops],
}))();

// ---------------------------------------------------------------------------
// Diverging
// ---------------------------------------------------------------------------

/** Diverging palette definition: an array of color stops with a neutral midpoint. */
export interface DivergingPalette {
  readonly name: string;
  readonly stops: readonly string[];
}

export const DIVERGING_RED_BLUE: DivergingPalette = {
  name: 'redBlue',
  stops: [
    '#b2182b', // strong red
    '#d6604d', // medium red
    '#f4a582', // light red
    '#f7f7f7', // neutral
    '#92c5de', // light blue
    '#4393c3', // medium blue
    '#2166ac', // strong blue
  ],
} as const;

export const DIVERGING_BROWN_TEAL: DivergingPalette = {
  name: 'brownTeal',
  stops: [
    '#8c510a', // strong brown
    '#bf812d', // medium brown
    '#dfc27d', // light brown
    '#f6e8c3', // neutral
    '#80cdc1', // light teal
    '#35978f', // medium teal
    '#01665e', // strong teal
  ],
} as const;

/** All diverging palettes keyed by name. */
export const DIVERGING_PALETTES: Record<string, string[]> = /* @__PURE__ */ (() => ({
  redBlue: [...DIVERGING_RED_BLUE.stops],
  brownTeal: [...DIVERGING_BROWN_TEAL.stops],
}))();

// ---------------------------------------------------------------------------
// Scheme name resolution (spec-level `scale: { scheme }` support)
// ---------------------------------------------------------------------------

/**
 * Vega-Lite scheme-name aliases mapped onto the openchart palettes.
 * Keys are lowercase. Only schemes with a faithful local equivalent are
 * aliased; unknown names fail validation with the supported list rather
 * than silently substituting an unrelated ramp.
 */
const VL_SCHEME_ALIASES: Record<string, string> = {
  blues: 'blue',
  greens: 'green',
  oranges: 'orange',
  purples: 'purple',
  teals: 'teal',
  redblue: 'redBlue',
  brownteal: 'brownTeal',
  // ColorBrewer BrBG, which brownTeal mirrors
  brownbluegreen: 'brownTeal',
  category10: 'categorical',
  tableau10: 'categorical',
};

/** Resolve an OpenChart or Vega-Lite scheme alias to its canonical name. */
export function canonicalSchemeName(name: string): string {
  return SEQUENTIAL_PALETTES[name] || DIVERGING_PALETTES[name]
    ? name
    : (VL_SCHEME_ALIASES[name.toLowerCase()] ?? name.toLowerCase());
}

/**
 * Resolve a scheme name to its palette stops. Accepts openchart palette names
 * (blue, green, orange, purple, teal, redBlue, brownTeal, categorical) and
 * common Vega-Lite aliases (blues, greens, ..., redblue, category10).
 * Case-insensitive. Returns undefined for unknown names.
 */
export function resolveSchemeName(name: string): string[] | undefined {
  const canonical = canonicalSchemeName(name);
  if (canonical === 'categorical') return [...CATEGORICAL_PALETTE];
  return SEQUENTIAL_PALETTES[canonical] ?? DIVERGING_PALETTES[canonical];
}

/** Scheme names accepted by `scale: { scheme }`, for validation messages. */
export const SUPPORTED_SCHEME_NAMES: readonly string[] = /* @__PURE__ */ (() => [
  ...Object.keys(SEQUENTIAL_PALETTES),
  ...Object.keys(DIVERGING_PALETTES),
  'categorical',
  ...Object.keys(VL_SCHEME_ALIASES),
])();

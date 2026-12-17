/**
 * Theme types: color palettes, typography, spacing, and chrome defaults.
 *
 * ThemeConfig is the user-facing partial config (all optional).
 * ResolvedTheme is the public fully resolved output type.
 */

import type { NeutralRamp } from '../colors/neutral';
import type { SupportedLocale } from '../locale/supported';
import type { ChromeAlign, ThemeLogo } from './spec';

// ---------------------------------------------------------------------------
// Token value (light/dark pair)
// ---------------------------------------------------------------------------

/**
 * A color token value: either a plain CSS color string, or a light/dark pair.
 * When a pair is given, the resolver picks the appropriate value based on
 * dark mode state. When a plain string is given, dark-mode adaptation
 * derives the dark value algorithmically (existing behavior).
 */
export type TokenValue = string | { light: string; dark: string };

// ---------------------------------------------------------------------------
// Series strategy
// ---------------------------------------------------------------------------

/**
 * Series color assignment strategy.
 *
 * - `'palette'` — always assign from the full categorical palette (current
 *   default, zero visual drift).
 * - `'accent-neutral'` — assign by series count: a single series gets the
 *   accent (first categorical color) only; 2-4 series get accent for the
 *   first and neutral grays for the rest; 5+ fall back to the full palette.
 */
export type SeriesStrategy = 'palette' | 'accent-neutral';

// ---------------------------------------------------------------------------
// Color palette types
// ---------------------------------------------------------------------------

/** Color palettes for the visualization. */
export interface ThemeColors {
  /**
   * Categorical palette for nominal data, used for *strokes* (line, rule,
   * point outlines, graph nodes). Array of CSS color strings.
   */
  categorical: string[];
  /**
   * Categorical palette for area-filling marks (bar, area, arc, waffle,
   * calendar, rect). Same hues as `categorical`, one step lighter and
   * quieter so a block of colour never shouts as loud as a line stroke.
   */
  categoricalFill: string[];
  /**
   * Hairline colour for structural rules (axis lines, table separators).
   * Distinct from `axis`, which is the tick-label ink.
   */
  hairline: string;
  /** Sequential palettes keyed by name. Each is an array of color stops from light to dark. */
  sequential: Record<string, string[]>;
  /** Default sequential ramp key; resolved to the first ramp when omitted or unknown. */
  defaultSequential?: string;
  /** Diverging palettes keyed by name. Each is an array of color stops with a neutral midpoint. */
  diverging: Record<string, string[]>;
  /** Background color for the visualization container. */
  background: string;
  /** Default text color. */
  text: string;
  /** Gridline color. */
  gridline: string;
  /** Zero-rule ink. Defaults to stronger contrast than ordinary gridlines. */
  gridlineZero?: string;
  /** Axis line and tick color. */
  axis: string;
  /** Annotation fill color. */
  annotationFill: string;
  /** Annotation text color. */
  annotationText: string;
  /** Annotation label color. */
  annotationLabel: string;
  /** Annotation muted color. */
  annotationMuted: string;
  /** Color for non-highlighted values. Light default #d4d4d8; dark default the neutral ramp's fgFaint. */
  muted: string;
  /** Annotation leader color. */
  annotationLeader: string;
  /** Annotation rule color. */
  annotationRule: string;
  /** Annotation rangefill color. */
  annotationRangeFill: string;
  /** Annotation markerfill color. */
  annotationMarkerFill: string;
  /** Annotation plate color. */
  annotationPlate: string;
  /** Missing-data map surface; omission derives from the current neutral ramp. */
  mapNoDataFill?: string;
  /** Missing-data map hatch ink; omission derives from the current neutral ramp. */
  mapNoDataHatch?: string;
  /** Interior geographic borders; omission uses the current mode-specific rule. */
  mapInteriorBorder?: string;
  /** Geographic outline ink; omission uses the current mode-specific rule. */
  mapOutlineBorder?: string;
  /** Semantic color for positive/up-trend values (e.g. sparkline trend coloring). */
  positive: string;
  /** Semantic color for negative/down-trend values (e.g. sparkline trend coloring). */
  negative: string;
}

/**
 * Colors on a resolved theme: everything in {@link ThemeColors} plus the
 * neutral ramp derived from the theme's own text/background pair.
 */
export interface ResolvedThemeColors extends ThemeColors {
  /** Key of the default sequential ramp in the merged palette record. */
  defaultSequential: string;
  /** Grays derived by mixing `text` toward `background`. */
  neutral: NeutralRamp;
}

// ---------------------------------------------------------------------------
// Typography types
// ---------------------------------------------------------------------------

/** Font size presets for the typography scale. */
export interface ThemeFontSizes {
  /** Title font size in pixels. */
  title: number;
  /** Subtitle font size in pixels. */
  subtitle: number;
  /** Body/label font size in pixels. */
  body: number;
  /** Small text (source, footer) font size in pixels. */
  small: number;
  /** Axis tick label font size in pixels. */
  axisTick: number;
  /** Series-name text in endpoint columns and interior area labels. */
  endpointLabel: number;
  /** Numerical endpoint value text. */
  endpointValue: number;
  /** KPI metric uppercase label font size in pixels. */
  metricLabel: number;
  /** KPI metric primary value font size in pixels. The delta and secondary
   *  values derive from this (each ~0.55x), so scaling this scales the whole cell. */
  metricValue: number;
}

/** Font weight presets. */
export interface ThemeFontWeights {
  /** Normal text weight. */
  normal: number;
  /** Medium text weight (subtitles). */
  medium: number;
  /** Semibold text weight (titles). */
  semibold: number;
  /** Bold text weight. */
  bold: number;
}

/** Complete typography configuration. */
export interface ThemeFonts {
  /** Primary font family. */
  family: string;
  /** Monospace font family (for tabular numbers). */
  mono: string;
  /** Font sizes. */
  sizes: ThemeFontSizes;
  /** Font weights. */
  weights: ThemeFontWeights;
}

// ---------------------------------------------------------------------------
// Spacing types
// ---------------------------------------------------------------------------

/** Spacing configuration in pixels. */
export interface ThemeSpacing {
  /** Padding inside the visualization container (all sides). */
  padding: number;
  /** Minimum separation between resolved endpoint label blocks. */
  endpointEntryGap: number;
  /** Gap between the endpoint name and its numerical value. */
  endpointValueGap: number;
  /** Gap between plot bounds and the endpoint column. */
  endpointColumnGap: number;
  /** Gap between chrome elements (title to subtitle, subtitle to chart, etc.). */
  chromeGap: number;
  /** Gap between the last chrome element and the chart area. */
  chromeToChart: number;
  /** Gap between chart area and source/footer below. */
  chartToFooter: number;
  /** Internal padding within the chart area (axes margins). */
  axisMargin: number;
  /** Height reserved below the chart area for x-axis tick labels (and optional axis title). */
  xAxisHeight: number;
  /** Gap in pixels between the x-axis line and the top of non-rotated tick label text. */
  xAxisLabelPadding: number;
}

// ---------------------------------------------------------------------------
// Chrome default styles
// ---------------------------------------------------------------------------

/** Default style configuration for a chrome text element. */
export interface ChromeDefaults {
  /** Additional space between characters in CSS pixels. */
  letterSpacing?: number;
  /** Font family override for this chrome element. */
  fontFamily?: string;
  /** Horizontal alignment of this chrome element. */
  align?: ChromeAlign;
  /** Display prefix, separate from the authored text. */
  prefix?: string;
  /** Font size in pixels. */
  fontSize: number;
  /** Font weight. */
  fontWeight: number;
  /** Text color (CSS color string). */
  color: string;
  /** Line height multiplier. */
  lineHeight: number;
}

/**
 * Editorial rule: a short colored bar drawn above the chrome block (the
 * Economist/FT masthead device). `null` on every theme that doesn't want one.
 */
export interface ThemeRule {
  /** Fill color (CSS color string). */
  color: string;
  /** Rule length in pixels. */
  width: number;
  /** Rule height in pixels. */
  thickness: number;
}

/** Default chrome styles for each element type. */
export interface ThemeChromeDefaults {
  eyebrow: ChromeDefaults;
  title: ChromeDefaults;
  subtitle: ChromeDefaults;
  source: ChromeDefaults;
  byline: ChromeDefaults;
  footer: ChromeDefaults;
}

// ---------------------------------------------------------------------------
// Resolved theme structure (authored overrides use ThemeConfig)
// ---------------------------------------------------------------------------

/**
 * Complete theme interface. Used internally after merging user overrides
 * onto defaults. All fields are required here (this is what the engine
 * works with).
 *
 * Users provide ThemeConfig (from spec.ts) which is the partial/optional
 * version. The theme resolver deep-merges ThemeConfig onto the default theme
 * to produce a ResolvedTheme.
 */
/** @internal Base structure before runtime color resolution. */
export interface ThemeBase {
  /** Theme logo, or null when no logo is configured. */
  logo: ThemeLogo | null;
  /** Canonical locale for number and date formatting. */
  locale: SupportedLocale;
  /** Color palettes. */
  colors: ThemeColors;
  /** Typography settings. */
  fonts: ThemeFonts;
  /** Spacing values in pixels. */
  spacing: ThemeSpacing;
  /** Border radius for containers and tooltips. */
  borderRadius: number;
  /** Default chrome text styles. */
  chrome: ThemeChromeDefaults;
  /**
   * Editorial rule above the chrome block. `null` (the default) draws nothing;
   * the `broadsheet` preset sets one.
   */
  rule: ThemeRule | null;
  /** Series color assignment strategy. Default: 'palette' (full categorical). */
  seriesStrategy: SeriesStrategy;
}

/** Fully resolved runtime theme, including color adaptation and token metadata. */
export interface ResolvedTheme extends ThemeBase {
  /** Colors plus the neutral ramp derived from `text` and `background`. */
  colors: ResolvedThemeColors;
  /** Whether dark mode adaptations have been applied to this theme. */
  isDark: boolean;
  /** Authored theme leaves, retained for CSS overrides and mode adaptation. @internal */
  _authored?: import('./spec').ThemeConfig;
  /**
   * Original light/dark token pairs from the user's ThemeConfig. Used
   * by adaptTheme() to skip algorithmic adaptation for tokens with
   * explicit dark values. Engine-internal, not part of the public API.
   * @internal
   */
  _tokenPairs?: Record<string, { light: string; dark: string }>;
  /** Original continuous palette pairs, indexed by palette name and stop. @internal */
  _rampPairs?: {
    sequential?: Record<string, ReadonlyArray<{ light: string; dark: string } | undefined>>;
    diverging?: Record<string, ReadonlyArray<{ light: string; dark: string } | undefined>>;
  };
}

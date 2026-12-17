/**
 * Role tables the theme resolver reads: which scalar color leaves exist under
 * `colors`, and how each one behaves when nobody authored it and the mode is
 * dark or the authored canvas is dark.
 */

import { ACHROMATIC_RAMP } from '../../colors/palettes';
import type { ThemeChromeDefaults, ThemeColors } from '../../types/theme';

/** The two modes a theme resolves for. */
export type ThemeMode = 'light' | 'dark';

/** How an unauthored color leaf changes with the mode. */
export type ColorRole =
  /** A base value still equal to the light default takes `dark` in dark mode. */
  | { kind: 'swap'; dark: string }
  /** Unauthored ink takes `dark` in dark mode and the dark token on a dark canvas. */
  | { kind: 'ink'; dark: string; canvas?: string }
  /** Unauthored knockouts take the opaque surface the theme paints on. */
  | { kind: 'surface' }
  /** No mode default: the base value stands unless a pair supplies one. */
  | { kind: 'keep' }
  /** Paint behind the chart, with its own dark-mode rule. */
  | { kind: 'background' };

/** Scalar color leaves, in the order v9 resolved them. */
export const COLOR_ROLES = /* @__PURE__ */ colorRoles();

// Reading the palette at module scope otherwise retains both tables on bare imports.
function colorRoles(): Readonly<Record<ScalarColorKey, ColorRole>> {
  return {
    background: { kind: 'background' },
    text: { kind: 'swap', dark: ACHROMATIC_RAMP.fg },
    gridline: { kind: 'swap', dark: 'rgba(255,255,255,0.06)' },
    hairline: { kind: 'swap', dark: 'rgba(255,255,255,0.14)' },
    // Tick labels are drawn in this color, so the dark default keeps WCAG AA.
    axis: { kind: 'swap', dark: '#a1a1aa' },
    annotationFill: { kind: 'swap', dark: 'rgba(255,255,255,0.06)' },
    annotationText: { kind: 'swap', dark: ACHROMATIC_RAMP.fgMuted },
    annotationLabel: { kind: 'ink', dark: '#d1d5db' },
    annotationMuted: { kind: 'ink', dark: '#9ca3af' },
    muted: { kind: 'ink', dark: ACHROMATIC_RAMP.fgFaint, canvas: ACHROMATIC_RAMP.fgFaint },
    annotationLeader: { kind: 'ink', dark: '#9aa0a6' },
    annotationRule: { kind: 'ink', dark: '#9ca3af' },
    annotationRangeFill: { kind: 'ink', dark: '#f0c040' },
    annotationMarkerFill: { kind: 'surface' },
    annotationPlate: { kind: 'surface' },
    gridlineZero: { kind: 'ink', dark: 'rgba(255,255,255,0.24)' },
    mapNoDataFill: { kind: 'keep' },
    mapNoDataHatch: { kind: 'keep' },
    mapInteriorBorder: { kind: 'ink', dark: 'rgba(255,255,255,0.18)' },
    mapOutlineBorder: { kind: 'ink', dark: 'rgba(255,255,255,0.38)' },
    positive: { kind: 'swap', dark: '#4ade80' },
    negative: { kind: 'swap', dark: '#f87171' },
  };
}

/** Scalar color keys, the leaves an authored theme or a pair may set. */
export const SCALAR_COLOR_KEYS = /* @__PURE__ */ Object.keys(COLOR_ROLES) as ScalarColorKey[];

/** A scalar color leaf under `colors`. */
export type ScalarColorKey = Exclude<
  keyof ThemeColors,
  'categorical' | 'categoricalFill' | 'sequential' | 'diverging' | 'defaultSequential'
>;

/**
 * Eyebrow ink on dark surfaces. The light default (#0e7490) falls to about
 * 3.7:1 on the dark canvas, so dark mode and dark authored canvases swap it.
 */
export const EYEBROW_DARK = '#06b6d4';

/** Chrome text elements whose ink derives from the theme's text color. */
export const DERIVED_CHROME = ['title', 'subtitle', 'source', 'byline', 'footer'] as const;

/** The general font size each chrome element falls back to. */
export const CHROME_GENERAL_SIZE: Readonly<
  Record<(typeof DERIVED_CHROME)[number], 'title' | 'subtitle' | 'small'>
> = { title: 'title', subtitle: 'subtitle', source: 'small', byline: 'small', footer: 'small' };

/** Chrome element keys, in resolved order. */
export type ChromeElement = keyof ThemeChromeDefaults;

/** Spacing leaves an authored theme may set. */
export const SPACING_KEYS = [
  'padding',
  'chromeGap',
  'chromeToChart',
  'chartToFooter',
  'axisMargin',
  'xAxisHeight',
  'xAxisLabelPadding',
  'endpointEntryGap',
  'endpointValueGap',
  'endpointColumnGap',
] as const;

/**
 * Dark mode theme adaptation.
 *
 * Preserves hue of colors while adjusting lightness and saturation
 * to maintain the same relative contrast ratios on a dark background.
 */

import { hsl, rgb } from 'd3-color';
import { contrastRatio } from '../colors/contrast';
import type { ResolvedTheme } from '../types/theme';
import { adaptResolvedValues, resolveSources, sourcesOf } from './resolution/pipeline';
import { perceivedBrightness } from './resolution/surface';

// ---------------------------------------------------------------------------
// Color adaptation
// ---------------------------------------------------------------------------

/**
 * Adapt a single color for dark mode.
 *
 * Preserves the hue and adjusts lightness/saturation so the adapted
 * color has the same contrast ratio against darkBg as the original
 * had against lightBg.
 */
export function adaptColorForDarkMode(color: string, lightBg: string, darkBg: string): string {
  // Adapter only handles hex/rgb-style inputs. Raw oklch() and other
  // CSS Color 4 strings parse unreliably through d3-color in happy-dom,
  // so guard early instead of silently falling back to a default.
  if (rgb(color) == null) {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn(
        `[openchart] adaptColorForDarkMode: unparseable color "${color}", returning unchanged. Use precomputed sRGB hex.`,
      );
    }
    return color;
  }
  const originalRatio = contrastRatio(color, lightBg);
  const c = hsl(color);
  if (c == null || Number.isNaN(c.h)) {
    // Achromatic or invalid color: just adjust lightness
    const r = rgb(color);
    if (r == null) return color;
    const darkBgLum = perceivedBrightness(darkBg);
    const isLight = darkBgLum < 0.5;
    if (isLight) return color;
    // Invert the lightness
    const inverted = hsl(color);
    if (inverted == null) return color;
    inverted.l = 1 - inverted.l;
    return inverted.formatHex();
  }

  // Binary search for lightness that gives equivalent contrast on dark bg
  let lo = 0.0;
  let hi = 1.0;
  let bestColor = color;
  let bestDiff = Infinity;

  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    const candidate = hsl(c.h, c.s, mid);
    const hex = candidate.formatHex();
    const ratio = contrastRatio(hex, darkBg);
    const diff = Math.abs(ratio - originalRatio);

    if (diff < bestDiff) {
      bestDiff = diff;
      bestColor = hex;
    }

    if (ratio < originalRatio) {
      // Need more contrast = more lightness on dark bg
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return bestColor;
}

// ---------------------------------------------------------------------------
// Full theme adaptation
// ---------------------------------------------------------------------------

/**
 * Adapt an entire resolved theme for dark mode.
 *
 * A theme from `resolveTheme` or `resolveThemeScope` is rebuilt from its own
 * sources for dark mode, so nothing is adapted twice and an already dark
 * theme comes back unchanged. A light host snapshot has no dark color
 * information. Keep typography and spacing, and let the dark palette fill
 * in until the caller supplies a fresh snapshot via resolveThemeScope.
 * A theme built or copied elsewhere adapts from
 * its values: authored leaves keep their dark half or their value, and leaves
 * still at a light default take the dark default.
 */
export function adaptTheme(theme: ResolvedTheme): ResolvedTheme {
  const sources = sourcesOf(theme);
  if (!sources) return adaptResolvedValues(theme);
  if (sources.mode === 'dark') return theme;
  const { colors: _lightPaint, ...tree } = sources.host.tree;
  return resolveSources({ ...sources, host: { tree } }, 'dark', false);
}

// ---------------------------------------------------------------------------
// Light mode line stroke darkening
// ---------------------------------------------------------------------------

/**
 * Returns a darker variant of a color for use as a foreground stroke on
 * light backgrounds, where mid-lightness palette colors (e.g. cyan-500
 * `#06b6d4`) lack contrast against white. Drops HSL lightness by ~12%
 * absolute (clamped to >= 0) while preserving hue and saturation, which
 * reproduces the cyan-500 → cyan-600 step the cyan accent originally
 * needed and works for any other palette accent the user picks.
 *
 * Returns the input unchanged when:
 *   - the color is already dark enough (L <= ~0.40) — further darkening
 *     just muddies the stroke without adding contrast
 *   - the color isn't parseable
 *   - the color is achromatic (NaN hue) — HSL lightness on grays drifts
 *     toward black instead of staying neutral
 *
 * Exposed via the `--oc-accent-strong` CSS token.
 */
export function adaptForLightLineStroke(color: string): string {
  if (rgb(color) == null) return color;
  const c = hsl(color);
  if (c == null) return color;
  // Achromatic check: NaN hue OR low saturation. d3-color reports a valid
  // hue for grays whose RGB channels aren't perfectly equal (e.g. zinc
  // `#a1a1aa` has s≈0.05), so saturation is the more reliable signal.
  // Threshold 0.10 catches near-grays without tripping on real palette
  // colors (palette saturation is ≥ ~0.5).
  if (Number.isNaN(c.h) || c.s < 0.1) return color;
  if (c.l <= 0.4) return color;
  c.l = Math.max(0, c.l - 0.12);
  return c.formatHex();
}

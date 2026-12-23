/**
 * Shared `size` channel scale.
 *
 * Three marks map a quantitative field onto a visual magnitude, and each used to
 * build this scale inline with the same six lines and a different pair of
 * constants. A size legend has to resolve the *same* scale the marks resolve or
 * the key silently lies about what a big circle means, so the builder lives in
 * one place and everyone -- marks and legend -- calls it.
 *
 * The curve is the one thing that genuinely differs, and it is a perceptual
 * call, not a preference:
 *
 * - `sqrt` for circles (scatter, beeswarm). Perceived magnitude of a disc tracks
 *   its *area*, and area goes as r^2, so radius must go as sqrt(value).
 * - `linear` for glyphs (text). A word reads by its *height*, which is linear in
 *   font size. Running font size through sqrt would be cargo-culting the bubble
 *   math onto a channel that doesn't share its geometry.
 */

import type { DataRow, EncodingChannel } from '@opendata-ai/openchart-core';
import { max, min } from 'd3-array';
import { scaleLinear, scaleSqrt } from 'd3-scale';
import type { NormalizedChartSpec } from '../compiler/types';
import { finiteNumber } from '../data/finite-number';
import { interpolatesInArea } from './size-units';

/**
 * How a size value maps onto its visual magnitude. `sqrt` interpolates the radius along the
 * square root of the value. `area` interpolates the circle's area along the value.
 */
export type SizeCurve = 'sqrt' | 'linear' | 'area';

/**
 * A clamped scale from a domain to magnitudes along a curve. `range` is in magnitudes
 * (radii or font sizes) for every curve, `area` included.
 */
export function sizeCurveScale(
  curve: SizeCurve,
  domain: readonly [number, number],
  range: readonly [number, number],
): (value: number) => number {
  if (curve === 'area') {
    // Areas divide by pi at both ends, so squared radii interpolate the same way.
    const squared = scaleLinear()
      .domain(domain)
      .range(range.map((radius) => radius * radius))
      .clamp(true);
    return (value) => Math.sqrt(squared(value));
  }
  const build = curve === 'linear' ? scaleLinear : scaleSqrt;
  const scale = build().domain(domain).range(range).clamp(true);
  return (value) => scale(value);
}

/**
 * Per-mark size-scale defaults.
 *
 * These live here, next to the builder, rather than in each mark's compute
 * module -- because the size *legend* needs the exact same numbers, and a key
 * whose circles are a different size from the bubbles they explain is worse
 * than no key. One definition, imported by both, so they cannot drift.
 */
export const SIZE_SCALE_DEFAULTS = {
  /** Scatter bubbles. */
  point: { curve: 'sqrt', range: [3, 30] },
  /**
   * Beeswarm dots. Tighter than scatter's 3-30: large radii make the dodge
   * layout stack dots far past the lane, so the default cap stays low.
   */
  beeswarm: { curve: 'sqrt', range: [2, 10] },
  /**
   * Text glyphs. Linear, not sqrt -- a word reads by its height, which is
   * linear in font size, where a disc reads by its area.
   */
  text: { curve: 'linear', range: [11, 32] },
  /** Map point dots. sqrt for area-proportional, tighter range than scatter. */
  mapPoint: { curve: 'sqrt', range: [3, 20] },
  /** Map spikes. Linear: a spike reads by its height, where a disc reads by its area. */
  mapSpike: { curve: 'linear', range: [0, 60] },
  /** Map flow line stroke widths. */
  mapLine: { curve: 'linear', range: [1, 10] },
} as const satisfies Record<string, { curve: SizeCurve; range: readonly [number, number] }>;

/** Size-scale options for a mark, or null when the mark has no size channel. */
export function sizeScaleDefaultsFor(
  markType: string,
): { curve: SizeCurve; range: [number, number] } | null {
  const found = (
    SIZE_SCALE_DEFAULTS as Record<
      string,
      { curve: SizeCurve; range: readonly [number, number] } | undefined
    >
  )[markType];
  return found ? { curve: found.curve, range: [found.range[0], found.range[1]] } : null;
}

/** A resolved size scale plus the domain and range it was built from. */
export interface ResolvedSizeScale {
  /** Maps a data value to a visual magnitude (radius, or font size). */
  scale: (value: number) => number;
  /** The domain actually used: an explicit `scale.domain` wins over the data extent. */
  domain: [number, number];
  /** The output range actually used: an explicit `scale.range` wins over the default. */
  range: [number, number];
  /** The field the scale reads. */
  field: string;
  /** The curve actually used: `area` when the channel asks a circle to interpolate in area. */
  curve: SizeCurve;
}

/**
 * Build the size scale for a quantitative `size` encoding.
 *
 * Author overrides come from the encoding, mirroring the color path: an explicit
 * `scale.domain` (e.g. `[0, 900]`) keeps the largest datum below the max radius
 * so dense clusters don't blob together, and an explicit `scale.range` caps the
 * output magnitudes.
 *
 * The scale is **clamped**: a datum outside an explicit domain renders at the
 * range endpoint rather than running off to an absurd radius. A legend built
 * from this must therefore key the *domain*, not the data extent -- above an
 * explicit `domain[1]` every datum looks identical.
 *
 * `zeroBased` starts the inferred domain at zero and maps an inferred [0, 0]
 * domain to the first range value.
 *
 * Holes (`null`, `undefined`, `''`) are not zeros -- they are absent data --
 * and are dropped before the extent is fitted rather than coerced into it.
 *
 * @returns null when there is no size field, or when the domain is degenerate
 * (no finite values, or every value identical). A zero-width domain would map
 * every datum to the range's first value, so there is nothing to encode and
 * nothing to legend.
 */
export function buildSizeScale(
  sizeEncoding: EncodingChannel | undefined,
  data: readonly DataRow[],
  options: { curve: SizeCurve; range: readonly [number, number]; zeroBased?: boolean },
): ResolvedSizeScale | null {
  if (!sizeEncoding || !('field' in sizeEncoding) || !sizeEncoding.field) return null;
  const field = sizeEncoding.field;

  const values: number[] = [];
  for (const row of data) {
    const value = finiteNumber(row[field]);
    if (value !== undefined) values.push(value);
  }

  const explicitDomain = sizeEncoding.scale?.domain as [number, number] | undefined;

  // Nothing to fit a domain to. An explicit domain still stands on its own --
  // it is the author's, not the data's -- but without one there is no extent,
  // and `min([]) ?? 0` / `max([]) ?? 1` would fabricate a bogus [0, 1].
  if (!explicitDomain && values.length === 0) return null;

  const domain: [number, number] = explicitDomain ?? [
    options.zeroBased ? 0 : (min(values) as number),
    max(values) as number,
  ];

  const explicitRange = sizeEncoding.scale?.range as [number, number] | undefined;
  const range: [number, number] = explicitRange ?? [options.range[0], options.range[1]];
  if (options.zeroBased && !explicitDomain && domain[1] === 0) {
    return { scale: () => range[0], domain, range, field, curve: options.curve };
  }

  if (!Number.isFinite(domain[0]) || !Number.isFinite(domain[1]) || domain[0] >= domain[1]) {
    return null;
  }

  const curve =
    options.curve === 'sqrt' && interpolatesInArea(sizeEncoding) ? 'area' : options.curve;
  return { scale: sizeCurveScale(curve, domain, range), domain, range, field, curve };
}

/** Fix a fitted size domain to the spec's own rows, so a radius means the same in every panel. */
export function pinSizeDomain(spec: NormalizedChartSpec): NormalizedChartSpec {
  const size = spec.encoding.size as EncodingChannel | undefined;
  const defaults = sizeScaleDefaultsFor(spec.markType);
  if (!size || !('field' in size) || size.scale?.domain || !defaults) return spec;
  const domain = buildSizeScale(size, spec.data, defaults)?.domain;
  if (!domain) return spec;
  return {
    ...spec,
    encoding: { ...spec.encoding, size: { ...size, scale: { ...size.scale, domain } } },
  };
}

/**
 * Apply the theme palette as the color scale range when no explicit range was provided.
 *
 * Sequential scales take the first/last stops of the first sequential palette
 * (or the categorical endpoints as a fallback). Categorical scales get the
 * full categorical palette — the fill variant for area-filling marks, the
 * stroke variant otherwise. Highlight preserves authored palette colors for
 * highlighted values and replaces the rest with the theme's muted color.
 *
 * When `highlight` is non-empty, highlighted series get sequential palette
 * colors and muted series get a neutral gray.
 *
 * When `theme.seriesStrategy` is `'accent-neutral'`, low-cardinality
 * charts use accent + neutral grays instead of the full palette.
 */

import {
  CATEGORICAL_EXTENDED_PALETTE,
  type Encoding,
  type MarkType,
  type ResolvedTheme,
} from '@opendata-ai/openchart-core';
import type { ScaleLinear, ScaleOrdinal, ScaleQuantile } from 'd3-scale';
import type { ResolvedScales } from '../layout/scales';
import { sampleRampColors } from '../legend/continuous';

/**
 * Marks that fill an area rather than draw a stroke. These take the quieter
 * `categoricalFill` palette; everything else (line, rule, point, graph node)
 * takes the stroke palette.
 */
const FILL_MARKS: ReadonlySet<string> = new Set([
  'bar',
  'area',
  'arc',
  'waffle',
  'calendar',
  'rect',
]);

/**
 * Theme color applied to muted (non-highlighted) series.
 */
export function mutedSeriesColor(theme: ResolvedTheme): string {
  return theme.colors.muted;
}

/** Pick the stroke or the fill palette for a mark type. */
function paletteFor(theme: ResolvedTheme, markType?: MarkType): string[] {
  return markType && FILL_MARKS.has(markType)
    ? theme.colors.categoricalFill
    : theme.colors.categorical;
}

/**
 * Grow a palette past its own length with the extended ramp, so a seventh
 * series gets a new hue instead of repeating slot 1.
 */
function extendPalette(palette: string[], needed: number, dark: boolean): string[] {
  if (needed <= palette.length) return palette;
  const extra = dark
    ? ['#9bd2b4', '#644bb9', '#cd7d0f', '#af7dff', '#736437', '#c896af']
    : CATEGORICAL_EXTENDED_PALETTE;
  const out = [...palette];
  for (let i = 0; out.length < needed; i++) {
    out.push(extra[i % extra.length]);
  }
  return out;
}

/**
 * Slot-1 color for a mark with no color encoding: the accent, taken from the
 * palette the mark type draws from.
 */
export function defaultSeriesColor(theme: ResolvedTheme, markType?: MarkType): string {
  return paletteFor(theme, markType)[0];
}

/**
 * Warning for a domain that outruns the palette. A chart with more than six
 * categorical series is a chart that wants bucketing, faceting, or direct
 * labels; the extended ramp keeps it legible, not good.
 */
export function paletteOverflowWarnings(
  domainLength: number,
  theme: ResolvedTheme,
  markType?: MarkType,
): string[] {
  const palette = paletteFor(theme, markType);
  if (domainLength <= palette.length) return [];
  return [
    `[openchart] color encoding has ${domainLength} categories but the palette carries ${palette.length}; slots ${palette.length + 1}+ come from the extended ramp and are harder to tell apart. Bucket the tail, facet, or direct-label instead.`,
  ];
}

/**
 * Resolve the categorical color range for a color-scale domain.
 *
 * Single source of truth for categorical color assignment: the ordinal scale
 * (which colors the marks) and the legend (which colors the swatches) both go
 * through this, so highlight muting and the accent-neutral series strategy
 * stay in sync. Callers pass the domain in the same order the scale uses.
 *
 * The result is a d3 ordinal *range*, so callers index it the way d3 does:
 * `colors[domainIndex % colors.length]`. In the pass-through cases the full
 * palette comes back unsliced (d3 cycles it), matching the range the scale
 * carried before this was factored out.
 */
export function categoricalColorsForDomain(
  domain: string[],
  theme: ResolvedTheme,
  highlight?: string[],
  markType?: MarkType,
  explicitPalette?: string[],
): string[] {
  const palette = explicitPalette?.length
    ? explicitPalette
    : extendPalette(paletteFor(theme, markType), domain.length, theme.isDark);

  if (highlight && highlight.length > 0) {
    const highlightSet = new Set(highlight);
    const muted = mutedSeriesColor(theme);
    return domain.map((v, i) => (highlightSet.has(v) ? palette[i % palette.length] : muted));
  }

  if (explicitPalette?.length) return explicitPalette;

  const strategy = theme.seriesStrategy ?? 'palette';
  if (strategy !== 'accent-neutral') return palette;

  const count = domain.length;
  if (count <= 1) return [palette[0]];
  if (count > 4) return palette;

  // Prominence tracks contrast against the surface: on dark canvases the
  // brightest gray reads strongest, on light canvases the darkest.
  const neutrals = theme.isDark
    ? ['#bcbcc5', '#888891', '#5e5e67']
    : ['#44444d', '#6a6a73', '#93939c'];
  return domain.map((_, i) => (i === 0 ? palette[0] : neutrals[(i - 1) % neutrals.length]));
}

/** Apply palette defaults and highlight muting to the color scale's range in place. */
export function applyColorScaleRange(
  scales: ResolvedScales,
  encoding: Encoding,
  theme: ResolvedTheme,
  highlight?: string[],
  markType?: MarkType,
): string[] {
  if (!scales.color) return [];

  const explicitRange =
    encoding.color && 'field' in encoding.color ? encoding.color.scale?.range : undefined;
  if (explicitRange?.length) {
    if (highlight?.length && scales.color.type === 'ordinal') {
      const scale = scales.color.scale as ScaleOrdinal<string, string>;
      scale.range(
        categoricalColorsForDomain(
          scale.domain(),
          theme,
          highlight,
          markType,
          explicitRange.map(String),
        ),
      );
    }
    return [];
  }

  if (scales.color.type === 'sequential') {
    const seqStops =
      theme.colors.sequential[theme.colors.defaultSequential] ?? theme.colors.categorical;
    (scales.color.scale as unknown as ScaleLinear<string, string>).range([
      seqStops[0],
      seqStops[seqStops.length - 1],
    ]);
  } else if (
    scales.color.type === 'quantile' ||
    scales.color.type === 'quantize' ||
    scales.color.type === 'threshold'
  ) {
    // Binned color scales: replace the placeholder colors with the theme's
    // sequential ramp, sampled to the class count. Same ramp the gradient
    // legend and continuous marks use.
    const seqStops =
      theme.colors.sequential[theme.colors.defaultSequential] ?? theme.colors.categorical;
    const scale = scales.color.scale as unknown as ScaleQuantile<string>;
    scale.range(sampleRampColors(seqStops, scale.range().length));
  } else {
    const ordinalScale = scales.color.scale as ScaleOrdinal<string, string>;
    const domain = ordinalScale.domain();
    ordinalScale.range(categoricalColorsForDomain(domain, theme, highlight, markType));
    return paletteOverflowWarnings(domain.length, theme, markType);
  }
  return [];
}

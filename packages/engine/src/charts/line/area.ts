/**
 * Area chart mark computation.
 *
 * Uses D3 area() generator to produce AreaMark[] with top/bottom
 * boundary points and SVG path strings.
 *
 * Multi-series behavior (v8: VL-aligned defaults):
 * - Default for multi-series with `color` is **stacked** from a zero baseline.
 * - Overlap rendering is opt-out via `encoding.y.stack: null | false`.
 * - Overlap fills depend on the series count and highlight.
 */

import type {
  AreaMark,
  DataRow,
  Encoding,
  MarkAria,
  Rect,
  ResolvedTheme,
} from '@opendata-ai/openchart-core';
import { getRepresentativeColor, isGradientDef, isOpaqueColor } from '@opendata-ai/openchart-core';
import type { ScaleLinear } from 'd3-scale';
import { area, line } from 'd3-shape';
import { dedupeKeys, serializeKeyValue } from '../../compiler/keys';
import type { NormalizedChartSpec } from '../../compiler/types';
import { computeAreaStack } from '../../data/area-stack';
import { resolveAreaStackOrder } from '../../data/area-stack-order';
import type { ResolvedScales } from '../../layout/scales';
import { getColor, groupByField, resolveSeriesStroke, scaleValue, sortByField } from '../utils';
import { LINE_STROKE_WIDTH } from './compute';
import { resolveCurve } from './curves';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_FILL_OPACITY = 0.15;

/**
 * Resolve `encoding.y.stack` to a boolean: should we stack this area chart?
 *
 * Vega-Lite-aligned semantics:
 * - undefined | true | 'zero' | 'normalize' | 'center' -> stacked (default)
 * - null | false -> overlap (opt-out)
 */
function isStacked(stackProp: unknown): boolean {
  return stackProp !== null && stackProp !== false;
}

// Solo areas and sole highlights fade to the baseline. Two unhighlighted
// series or multiple highlights use flat translucent fills. Three or more
// unhighlighted series and all muted series draw as lines.
const SOLO_GRADIENT_STOPS = [
  { offset: 0, opacity: 0.2 },
  { offset: 1, opacity: 0 },
];

const OVERLAP_FILL_OPACITY = 0.12;

// Multi-series interval bands retain their lighter fade between y and y2.
const INTERVAL_GRADIENT_STOPS = [
  { offset: 0, opacity: 0.14 },
  { offset: 1, opacity: 0 },
];

// Stacked bands render FLAT. A vertical gradient inside a stacked band reads as
// a value change within the band, which is exactly the thing a stacked area is
// meant to encode with height; every editorial reference stacks flat.
const STACKED_FILL_OPACITY = 0.92;

// Muted stacked bands use lower fill opacity and a canvas-colored seam stroke
// so neighboring muted layers remain distinguishable instead of merging together.
const MUTED_STACKED_FILL_OPACITY = 0.42;
const MUTED_STACKED_SEAM_WIDTH = 1.5;
const LIGHT_SEAM_FALLBACK = '#ffffff';
const DARK_SEAM_FALLBACK = '#111827';

function resolveMutedSeamColor(theme?: ResolvedTheme): string {
  if (theme?.colors.background && isOpaqueColor(theme.colors.background)) {
    return theme.colors.background;
  }
  return theme?.isDark ? DARK_SEAM_FALLBACK : LIGHT_SEAM_FALLBACK;
}

function buildGradientFill(
  colorStr: string,
  stops: ReadonlyArray<{ offset: number; opacity: number }>,
): import('@opendata-ai/openchart-core').GradientDef {
  return {
    gradient: 'linear',
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 1,
    stops: stops.map((s) => ({ offset: s.offset, color: colorStr, opacity: s.opacity })),
  };
}

// ---------------------------------------------------------------------------
// Single / overlap area (non-stacked)
// ---------------------------------------------------------------------------

type AreaGeometrySpec = NormalizedChartSpec & { overlapFillSeriesCount?: number };

/** Count observed series eligible for a default fill over the full figure. */
export function countOverlapFillSeries(
  spec: NormalizedChartSpec,
  scales: ResolvedScales,
): number | undefined {
  const { x, y, color, y2 } = spec.encoding;
  if (
    !x ||
    !y ||
    isStacked(y.stack) ||
    y2 ||
    !color ||
    !('field' in color) ||
    !scales.x ||
    !scales.y ||
    spec.markDef.fill != null ||
    spec.markDef.fillOpacity != null
  )
    return undefined;

  const highlight = new Set(spec.highlight);
  const series = new Set<string>();
  for (const row of spec.data) {
    const key = String(row[color.field] ?? '__default__');
    if (series.has(key) || (highlight.size && !highlight.has(key))) continue;
    if (
      scaleValue(scales.x.scale, scales.x.type, row[x.field]) !== null &&
      scaleValue(scales.y.scale, scales.y.type, row[y.field]) !== null
    )
      series.add(key);
  }
  return series.size;
}

/** Compute one baseline area or interval band per series. */
function computeSingleArea(
  spec: AreaGeometrySpec,
  scales: ResolvedScales,
  _chartArea: Rect,
  theme?: ResolvedTheme,
): AreaMark[] {
  const encoding = spec.encoding as Encoding;
  const xChannel = encoding.x;
  const yChannel = encoding.y;

  if (!xChannel || !yChannel || !scales.x || !scales.y) return [];

  const yScale = scales.y.scale as ScaleLinear<number, number>;
  // Use the domain minimum as the baseline so the area fill doesn't drop
  // below the visible scale range when zero: false excludes 0 from the domain.
  const domain = yScale.domain();
  const baselineY = yScale(Math.min(domain[0], domain[1]));

  const colorField = encoding.color && 'field' in encoding.color ? encoding.color.field : undefined;
  const groups = groupByField(spec.data, colorField);
  const y2Channel = encoding.y2;
  const highlight = new Set(spec.highlight);
  const fillSeriesCount = spec.overlapFillSeriesCount ?? countOverlapFillSeries(spec, scales) ?? 1;

  const marks: AreaMark[] = [];

  for (const [seriesKey, rows] of groups) {
    const color = getColor(scales, seriesKey);

    // Sort rows by x-axis field so areas draw left-to-right.
    // For nominal/ordinal axes, preserve data order.
    const sortedRows =
      xChannel.type === 'nominal' || xChannel.type === 'ordinal'
        ? rows
        : sortByField(rows, xChannel.field);

    // Compute points, filtering out null values
    const validPoints: {
      x: number;
      yTop: number;
      yBottom: number;
      row: DataRow;
      segment: number;
    }[] = [];
    const segments: (typeof validPoints)[] = [[]];

    for (const row of sortedRows) {
      const xVal = scaleValue(scales.x.scale, scales.x.type, row[xChannel.field]);
      const yVal = scaleValue(scales.y.scale, scales.y.type, row[yChannel.field]);

      const yBottomVal = y2Channel
        ? scaleValue(scales.y.scale, scales.y.type, row[y2Channel.field])
        : baselineY;
      if (xVal === null || yVal === null || yBottomVal === null) {
        if (segments[segments.length - 1].length > 0) segments.push([]);
        continue;
      }

      const point = { x: xVal, yTop: yVal, yBottom: yBottomVal, row, segment: segments.length - 1 };
      validPoints.push(point);
      segments[segments.length - 1].push(point);
    }

    if (validPoints.length === 0) continue;

    // Build the area path with configured interpolation
    const curve = resolveCurve(spec.markDef.interpolate);
    const areaGenerator = area<{ x: number; yTop: number; yBottom: number }>()
      .x((d) => d.x)
      .y0((d) => d.yBottom)
      .y1((d) => d.yTop)
      .curve(curve);

    const bandSegments = segments.filter((segment) => segment.length > 1);
    const pathStr = bandSegments.map((segment) => areaGenerator(segment) ?? '').join(' ');

    // Top-line path for stroking only the data line (not the baseline)
    const topLineGenerator = line<{ x: number; yTop: number }>()
      .x((d) => d.x)
      .y((d) => d.yTop)
      .curve(curve);
    const topPathStr = bandSegments.map((segment) => topLineGenerator(segment) ?? '').join(' ');

    const topPoints = validPoints.map((p) => ({ x: p.x, y: p.yTop }));
    const bottomPoints = validPoints.map((p) => ({ x: p.x, y: p.yBottom }));

    const ariaLabel =
      seriesKey === '__default__'
        ? `Area with ${validPoints.length} data points`
        : `${seriesKey}: area with ${validPoints.length} data points`;

    const aria: MarkAria = { label: ariaLabel };

    const markFill = spec.markDef.fill;
    const colorStr = getRepresentativeColor(color);
    let fillValue: string | import('@opendata-ai/openchart-core').GradientDef;
    let fillOpacity: number;

    if (markFill != null) {
      fillValue = markFill;
      fillOpacity = isGradientDef(markFill)
        ? 1
        : (spec.markDef.fillOpacity ??
          spec.markDef.opacity ??
          (y2Channel ? 0.25 : DEFAULT_FILL_OPACITY));
    } else if (spec.markDef.fillOpacity != null) {
      fillValue = colorStr;
      fillOpacity = spec.markDef.fillOpacity;
    } else if (y2Channel) {
      fillValue = buildGradientFill(
        colorStr,
        groups.size > 1 ? INTERVAL_GRADIENT_STOPS : SOLO_GRADIENT_STOPS,
      );
      fillOpacity = 1;
    } else if (
      (colorField && highlight.size > 0 && !highlight.has(seriesKey)) ||
      (highlight.size === 0 && fillSeriesCount > 2)
    ) {
      fillValue = colorStr;
      fillOpacity = 0;
    } else if (fillSeriesCount > 1) {
      fillValue = colorStr;
      fillOpacity = OVERLAP_FILL_OPACITY;
    } else {
      fillValue = buildGradientFill(colorStr, SOLO_GRADIENT_STOPS);
      fillOpacity = 1;
    }

    const keyField = encoding.key && 'field' in encoding.key ? encoding.key.field : undefined;
    const rawPointKeys = validPoints.map((p) =>
      keyField ? serializeKeyValue(p.row[keyField]) : serializeKeyValue(p.row[xChannel.field]),
    );

    marks.push({
      type: 'area',
      key: seriesKey === '__default__' ? 'area' : seriesKey,
      pointKeys: dedupeKeys(rawPointKeys),
      interpolate: spec.markDef.interpolate ?? 'monotone',
      topPoints,
      bottomPoints,
      path: pathStr,
      topPath: topPathStr,
      fill: fillValue,
      fillOpacity: fillOpacity,
      // The top edge is a foreground stroke, so it goes through the same
      // light-canvas adaptation as a line mark's stroke. Otherwise the area's
      // own top path and the LineMark the renderer draws over it (both from
      // this series color) come out as two different colors.
      stroke:
        spec.markDef.stroke ??
        resolveSeriesStroke(spec, isGradientDef(fillValue) ? color : fillValue, theme),
      strokeWidth: spec.markDef.strokeWidth ?? LINE_STROKE_WIDTH,
      seriesKey: seriesKey === '__default__' ? undefined : seriesKey,
      data: validPoints.map((p) => p.row),
      dataPoints: validPoints.map((p) => ({ x: p.x, y: p.yTop, datum: p.row, segment: p.segment })),
      aria,
    });
  }

  return marks;
}

// ---------------------------------------------------------------------------
// Stacked area
// ---------------------------------------------------------------------------

function computeStackedArea(
  spec: NormalizedChartSpec,
  scales: ResolvedScales,
  chartArea: Rect,
  theme?: ResolvedTheme,
): AreaMark[] {
  const encoding = spec.encoding as Encoding;
  const xChannel = encoding.x;
  const yChannel = encoding.y;
  const colorField = encoding.color && 'field' in encoding.color ? encoding.color.field : undefined;

  if (!xChannel || !yChannel || !scales.x || !scales.y || !colorField) {
    // If no color field, can't stack -- fall back to single area
    return computeSingleArea(spec, scales, chartArea, theme);
  }

  const stackProp = yChannel.stack;
  const { stackedData, rowsByXSeries, missingBoundaries } = computeAreaStack(
    spec.data,
    xChannel.field,
    yChannel.field,
    colorField,
    xChannel.type,
    yChannel.stack,
    spec.areaStackCache,
    resolveAreaStackOrder(spec.encoding, spec.highlight, spec.data),
  );
  const yScale = scales.y.scale as ScaleLinear<number, number>;
  const highlightSet = spec.highlight && spec.highlight.length > 0 ? new Set(spec.highlight) : null;
  const marks: AreaMark[] = [];

  for (const layer of stackedData) {
    const seriesKey = layer.key;
    const isMuted = highlightSet !== null && !highlightSet.has(seriesKey);
    const color = getColor(scales, seriesKey);

    const validPoints: {
      x: number;
      yTop: number;
      yBottom: number;
      xKey: string;
      datum: DataRow;
      observed: boolean;
      segment: number;
    }[] = [];
    const segments: (typeof validPoints)[] = [[]];

    for (const d of layer) {
      const xVal = scaleValue(scales.x.scale, scales.x.type, d.data.__x__);

      const xKey = String(d.data.__x__);
      const yTop = yScale(d[1] as number);
      const yBottom = yScale(d[0] as number);
      if (
        xVal === null ||
        missingBoundaries.has(xKey) ||
        !Number.isFinite(yTop) ||
        !Number.isFinite(yBottom)
      ) {
        if (segments[segments.length - 1].length > 0) segments.push([]);
        continue;
      }

      const datum = rowsByXSeries.get(`${xKey}::${seriesKey}`) ?? d.data;
      const point = {
        x: xVal,
        yTop,
        yBottom,
        xKey,
        datum,
        observed: rowsByXSeries.has(`${xKey}::${seriesKey}`),
        segment: segments.length - 1,
      };
      validPoints.push(point);
      segments[segments.length - 1].push(point);
    }

    if (validPoints.length === 0) continue;

    const stackCurve = resolveCurve(spec.markDef.interpolate);
    const areaGenerator = area<{ x: number; yTop: number; yBottom: number }>()
      .x((p) => p.x)
      .y0((p) => p.yBottom)
      .y1((p) => p.yTop)
      .curve(stackCurve);

    const bandSegments = segments.filter((segment) => segment.length > 1);
    const pathStr = bandSegments.map((segment) => areaGenerator(segment) ?? '').join(' ');

    const topLineGenerator = line<{ x: number; yTop: number }>()
      .x((p) => p.x)
      .y((p) => p.yTop)
      .curve(stackCurve);
    const topPathStr = bandSegments.map((segment) => topLineGenerator(segment) ?? '').join(' ');

    const topPoints = validPoints.map((p) => ({ x: p.x, y: p.yTop }));
    const bottomPoints = validPoints.map((p) => ({ x: p.x, y: p.yBottom }));

    const aria: MarkAria = {
      label: `${seriesKey}: stacked area with ${validPoints.length} data points`,
    };

    // Flat per-layer fill. User-supplied markDef.fill (string or gradient)
    // overrides it just like in single-area mode.
    const markFill = spec.markDef.fill;
    let fillValue: string | import('@opendata-ai/openchart-core').GradientDef;
    let fillOpacity: number;

    if (markFill != null) {
      fillValue = markFill;
      fillOpacity = isGradientDef(markFill)
        ? 1
        : (spec.markDef.fillOpacity ?? spec.markDef.opacity ?? 0.7);
    } else {
      fillValue = getRepresentativeColor(color);
      // Same precedence as the non-stacked path: an explicit fillOpacity is
      // the author's, and stacking shouldn't quietly overwrite it.
      const defaultFillOpacity = isMuted ? MUTED_STACKED_FILL_OPACITY : STACKED_FILL_OPACITY;
      fillOpacity = spec.markDef.fillOpacity ?? defaultFillOpacity;
    }

    const stroke = isMuted ? resolveMutedSeamColor(theme) : resolveSeriesStroke(spec, color, theme);
    const strokeWidth = isMuted ? MUTED_STACKED_SEAM_WIDTH : 1;

    const rawPointKeys = validPoints.map((point) => serializeKeyValue(point.xKey));

    marks.push({
      type: 'area',
      key: seriesKey,
      pointKeys: dedupeKeys(rawPointKeys),
      interpolate: spec.markDef.interpolate ?? 'monotone',
      topPoints,
      bottomPoints,
      path: pathStr,
      topPath: topPathStr,
      fill: fillValue,
      fillOpacity,
      stroke,
      strokeWidth,
      seriesKey,
      stacked: true,
      stackIndex: layer.index,
      stackNormalized: stackProp === 'normalize',
      data: validPoints.map((point) => point.datum),
      dataPoints: validPoints.map((point) => ({
        x: point.x,
        y: point.yTop,
        yBottom: point.yBottom,
        datum: point.datum,
        observed: point.observed,
        segment: point.segment,
      })),
      aria,
    });
  }

  return marks;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Compute area marks from a normalized chart spec.
 *
 * Behavior depends on `encoding.y.stack` (Vega-Lite aligned):
 * - `undefined | true | 'zero' | 'normalize' | 'center'` -> stacked (default for multi-series)
 * - `null | false` -> overlap
 *
 * Without a `color` field, the stacked branch falls back to single-area geometry.
 */
export function computeAreaGeometry(
  spec: AreaGeometrySpec,
  scales: ResolvedScales,
  chartArea: Rect,
  theme?: ResolvedTheme,
): AreaMark[] {
  const encoding = spec.encoding as Encoding;
  const yChannel = encoding.y;

  let marks: AreaMark[];
  if (yChannel && isStacked(yChannel.stack)) {
    marks = computeStackedArea(spec, scales, chartArea, theme);
  } else {
    marks = computeSingleArea(spec, scales, chartArea, theme);
  }

  // Dedupe area mark keys
  const areaKeys = dedupeKeys(marks.map((m) => m.key!));
  marks.forEach((m, i) => {
    m.key = areaKeys[i];
  });

  const highlight = spec.highlight ?? [];
  if (highlight.length > 0) {
    const highlightSet = new Set(highlight);
    marks.sort((a, b) => {
      const aMuted = a.seriesKey != null && !highlightSet.has(a.seriesKey);
      const bMuted = b.seriesKey != null && !highlightSet.has(b.seriesKey);
      if (aMuted === bMuted) return 0;
      return aMuted ? -1 : 1;
    });
  }

  return marks;
}

/** Only multi-observation segments form filled bands. */
export function computeAreaMarks(
  spec: NormalizedChartSpec,
  scales: ResolvedScales,
  chartArea: Rect,
  theme?: ResolvedTheme,
): AreaMark[] {
  return computeAreaGeometry(spec, scales, chartArea, theme).filter((mark) => !!mark.path?.trim());
}

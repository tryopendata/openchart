import { formatRawNumber } from '@opendata-ai/openchart-core';
/**
 * Line chart mark computation.
 *
 * Takes a normalized chart spec with resolved scales and produces
 * LineMark[] and PointMark[] arrays for rendering. Groups data by
 * color field for multi-series, uses D3 line() generator for SVG
 * path computation, and handles missing data with line breaks.
 */

import type {
  DataRow,
  Encoding,
  GradientDef,
  LayoutStrategy,
  LineMark,
  MarkAria,
  PointMark,
  Rect,
  ResolvedTheme,
} from '@opendata-ai/openchart-core';
import { getRepresentativeColor } from '@opendata-ai/openchart-core';
import { line } from 'd3-shape';
import { dedupeKeys, serializeKeyValue } from '../../compiler/keys';
import type { NormalizedChartSpec } from '../../compiler/types';
import { finiteNumber } from '../../data/finite-number';
import type { ResolvedScales } from '../../layout/scales';
import {
  getColor,
  getSequentialColor,
  groupByField,
  resolveKnockoutColor,
  resolveSeriesStroke,
  scaleValue,
  sortByField,
} from '../utils';
import { resolveCurve } from './curves';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Default stroke width for line marks. Sparklines and the area top edge use
 *  the same width so the visual weight matches the rest of the chart family. */
export const LINE_STROKE_WIDTH = 2;

/** Default radius for point marks (hover targets). */
export const DEFAULT_POINT_RADIUS = 3;

/** Radius of the terminator dot emitted by `mark.point: 'last' | 'first'`. */
const ENDPOINT_DOT_RADIUS = 4;

/** Dash patterns cycled through by the strokeDash encoding, assigned in the
 *  ordinal (first-seen data) order of the field values. The first value
 *  renders solid so single-value charts keep the default look. */
const STROKE_DASH_PATTERNS = ['', '6 4', '2 3', '8 4 2 4', '4 4', '1 3'];

/**
 * Dash pattern per strokeDash value, in explicit `scale.domain` order, then
 * first-seen data order. Shared with the legend so swatches match the lines.
 */
export function strokeDashPatterns(spec: NormalizedChartSpec): Map<string, string> {
  const patterns = new Map<string, string>();
  const dash = spec.encoding.strokeDash;
  if (!dash || !('field' in dash) || !dash.field) return patterns;
  const domain = (dash.scale?.domain as unknown[] | undefined) ?? [];
  for (const value of [...domain, ...spec.data.map((row) => row[dash.field])]) {
    if (value == null) continue;
    const key = String(value);
    if (!patterns.has(key))
      patterns.set(key, STROKE_DASH_PATTERNS[patterns.size % STROKE_DASH_PATTERNS.length]);
  }
  return patterns;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Compute line marks from a normalized chart spec.
 *
 * Produces one LineMark per series (grouped by color field) plus
 * PointMark entries at each data point for hover targets. Missing
 * data (null/undefined y values) breaks the line path.
 */
export function computeLineMarks(
  spec: NormalizedChartSpec,
  scales: ResolvedScales,
  _chartArea: Rect,
  _strategy: LayoutStrategy,
  theme?: ResolvedTheme,
): (LineMark | PointMark)[] {
  const encoding = spec.encoding as Encoding;
  const xChannel = encoding.x;
  const yChannel = encoding.y;

  if (!xChannel || !yChannel || !scales.x || !scales.y) {
    return [];
  }

  const colorEnc = encoding.color && 'field' in encoding.color ? encoding.color : undefined;
  const isSequentialColor = colorEnc?.type === 'quantitative';
  // Sequential color: single series, per-point coloring. Categorical: group by color field.
  const colorField = isSequentialColor ? undefined : colorEnc?.field;
  const sequentialColorField = isSequentialColor ? colorEnc.field : undefined;
  // strokeDash encoding: differentiate series by dash pattern (VL aligned).
  // Without a color channel, the strokeDash field becomes the series grouping
  // so each dash value renders as its own line. With a color channel, each
  // series takes the dash of its first row (typically the same field).
  const dashEnc =
    encoding.strokeDash && 'field' in encoding.strokeDash ? encoding.strokeDash : undefined;
  const dashField = dashEnc?.field;
  const dashPatterns = strokeDashPatterns(spec);
  const groups = groupByField(spec.data, colorField ?? dashField);
  // Point separator stroke: the classic white halo reads as a bright ring grid
  // on a dark canvas, so match the resolved background when it is opaque
  // enough to sit behind the dots. Mirrors the scatter knockout stroke.
  const pointSeparator = resolveKnockoutColor(theme);
  const mutedMarks: (LineMark | PointMark)[] = [];
  const highlightedMarks: (LineMark | PointMark)[] = [];
  const highlight = spec.highlight ?? [];
  const highlightActive = highlight.length > 0;

  for (const [seriesKey, rows] of groups) {
    // For sequential color, use a mid-range color for the line stroke
    const color: string | GradientDef = isSequentialColor
      ? getSequentialColor(scales, _getMidValue(rows, sequentialColorField!))
      : getColor(scales, seriesKey);
    // markDef.stroke wins over the scale-derived color when set explicitly.
    // Sparkline mode injects this via applySparklineDefaults to carry the
    // trend color; users can also set it directly to override the palette.
    //
    // A palette-derived stroke on a light canvas goes through
    // resolveSeriesStroke first: the accent (cyan-500) is tuned as a fill and
    // only clears 2.4:1 on white, which is too thin for a 2px line. The
    // darkened variant clears 3:1. An explicit markDef.stroke is the author's
    // call and passes through untouched, as does an explicit
    // encoding.color.scale.range, as does anything on a dark canvas.
    // Legend swatches and endpoint labels call the same helper so the chrome
    // can never show a different color than the line it names.
    const strokeColor = spec.markDef.stroke ?? resolveSeriesStroke(spec, color, theme);

    // Sort rows by x-axis field so lines draw left-to-right.
    // For nominal/ordinal axes, preserve data order since there's no
    // natural sort and the scale domain already reflects intended order.
    const sortedRows =
      xChannel.type === 'nominal' || xChannel.type === 'ordinal'
        ? rows
        : sortByField(rows, xChannel.field);

    // Compute pixel positions for each data point, preserving nulls
    // for line break handling
    const pointsWithData: {
      x: number;
      y: number;
      row: DataRow;
    }[] = [];

    // We need to track segments separated by null values
    const segments: { x: number; y: number; row: DataRow }[][] = [];
    let currentSegment: { x: number; y: number; row: DataRow }[] = [];

    for (const row of sortedRows) {
      const xVal = scaleValue(scales.x.scale, scales.x.type, row[xChannel.field]);
      const yVal = scaleValue(scales.y.scale, scales.y.type, row[yChannel.field]);

      if (xVal === null || yVal === null) {
        // Break the line here. Push current segment if non-empty.
        if (currentSegment.length > 0) {
          segments.push(currentSegment);
          currentSegment = [];
        }
        continue;
      }

      const point = { x: xVal, y: yVal, row };
      currentSegment.push(point);
      pointsWithData.push(point);
    }

    // Push the last segment
    if (currentSegment.length > 0) {
      segments.push(currentSegment);
    }

    // Build the D3 line generator with configured interpolation
    const curve = resolveCurve(spec.markDef.interpolate);
    const lineGenerator = line<{ x: number; y: number }>()
      .x((d) => d.x)
      .y((d) => d.y)
      .curve(curve);

    // Combine all segments into a single path string with M/L commands.
    // Each segment starts a new M (moveto) command, creating line breaks
    // where data is missing.
    const allPoints: { x: number; y: number }[] = [];
    const pathParts: string[] = [];

    const isolatedRows = new Set(
      segments.filter((segment) => segment.length === 1).map((segment) => segment[0].row),
    );
    const linePointsWithData = pointsWithData.filter((point) => !isolatedRows.has(point.row));
    for (const segment of segments) {
      if (segment.length < 2) continue;
      const pathStr = lineGenerator(segment);
      if (pathStr) {
        pathParts.push(pathStr);
      }
      allPoints.push(...segment);
    }

    // Skip this series if there are no valid data points
    if (pointsWithData.length === 0) continue;

    const ariaLabel =
      seriesKey === '__default__'
        ? `Line with ${allPoints.length} data points`
        : `${seriesKey}: line with ${allPoints.length} data points`;

    const aria: MarkAria = {
      label: ariaLabel,
    };

    // Combine D3 curve path segments into a single path string.
    // Each segment produces a smooth monotone curve; line breaks between
    // segments are created by starting a new M command.
    const combinedPath = pathParts.join(' ');

    // Look up per-series style overrides
    const seriesStyleKey = seriesKey === '__default__' ? undefined : seriesKey;
    const styleOverride = seriesStyleKey ? spec.seriesStyles?.[seriesStyleKey] : undefined;

    const isMuted = highlightActive && !highlight.includes(seriesKey);
    let resolvedStrokeWidth =
      styleOverride?.strokeWidth ?? spec.markDef.strokeWidth ?? LINE_STROKE_WIDTH;
    if (isMuted) {
      resolvedStrokeWidth = Math.max(1, resolvedStrokeWidth * 0.75);
    }

    // Map lineStyle to SVG strokeDasharray. Explicit seriesStyles win over
    // the strokeDash encoding.
    let strokeDasharray: string | undefined;
    if (styleOverride?.lineStyle === 'dashed') strokeDasharray = '6 4';
    else if (styleOverride?.lineStyle === 'dotted') strokeDasharray = '2 3';
    else if (dashField) {
      const dashValue = rows[0]?.[dashField];
      const pattern = dashValue == null ? undefined : dashPatterns.get(String(dashValue));
      if (pattern) strokeDasharray = pattern;
    }

    // Create the LineMark with the combined path points.
    // The points array includes all valid points across all segments.
    // dataPoints carries pixel coordinates + original data for voronoi tooltip overlay.
    const keyField = encoding.key && 'field' in encoding.key ? encoding.key.field : undefined;
    const rawPointKeys = linePointsWithData.map((p) =>
      keyField ? serializeKeyValue(p.row[keyField]) : serializeKeyValue(p.row[xChannel.field]),
    );

    const lineMark: LineMark = {
      type: 'line',
      key: seriesStyleKey ?? 'series',
      pointKeys: dedupeKeys(rawPointKeys),
      interpolate: spec.markDef.interpolate ?? 'monotone',
      points: allPoints,
      path: combinedPath,
      stroke: strokeColor,
      strokeWidth: resolvedStrokeWidth,
      strokeDasharray,
      opacity: styleOverride?.opacity,
      seriesKey: seriesStyleKey,
      data: linePointsWithData.map((p) => p.row),
      dataPoints: linePointsWithData.map((p) => ({ x: p.x, y: p.y, datum: p.row })),
      aria,
    };

    const bucket = isMuted ? mutedMarks : highlightedMarks;
    if (allPoints.length > 1) bucket.push(lineMark);

    // Emit PointMark objects when markDef.point is truthy, or when sequential
    // color is active (points carry the gradient since SVG paths are single-color).
    const markPoint = spec.markDef.point;
    const isSingleEndpoint = markPoint === 'last' || markPoint === 'first';
    const showPoints =
      markPoint === true ||
      markPoint === 'transparent' ||
      markPoint === 'endpoints' ||
      isSingleEndpoint ||
      isSequentialColor;

    if (showPoints || isolatedRows.size > 0) {
      const isTransparent = markPoint === 'transparent';
      const isEndpoints = markPoint === 'endpoints';
      // Also respect per-series showPoints override
      const seriesShowPoints = styleOverride?.showPoints !== false;
      const lastIdx = pointsWithData.length - 1;

      for (let i = 0; i < pointsWithData.length; i++) {
        const p = pointsWithData[i];
        const isolated = isolatedRows.has(p.row);
        if (isolated && markPoint === false) {
          spec.markWarnings?.push(
            `[openchart] Isolated point in series "${seriesKey}" at index ${i} is hidden by point: false.`,
          );
          continue;
        }
        if (!isolated && !showPoints) continue;
        const isEndpoint = i === 0 || i === lastIdx;
        const isLast = i === lastIdx;
        const isFirst = i === 0;
        // Single-endpoint mode ('last' / 'first'): emit only the chosen point.
        // Skip the others entirely instead of emitting invisible placeholders.
        if (isSingleEndpoint && !isolated) {
          if (markPoint === 'last' && !isLast) continue;
          if (markPoint === 'first' && !isFirst) continue;
        }
        const visible =
          isolated || (seriesShowPoints && !isTransparent && (!isEndpoints || isEndpoint));
        // Sequential color: each point gets colored by its data value
        let pointColor = color;
        if (isSequentialColor) {
          const value = finiteNumber(p.row[sequentialColorField!]);
          pointColor = value !== undefined ? getSequentialColor(scales, value) : color;
        }
        const hollow = !isolated && isEndpoints && visible;
        const pointColorStr = getRepresentativeColor(pointColor);
        // 'last' / 'first' render as a tight filled terminator dot in the line
        // color — no white halo, no hollow ring. Marked decorative because the
        // data point already exists on the line and gets described by the a11y
        // data table; the dot is purely visual.
        const pointKey = keyField
          ? serializeKeyValue(p.row[keyField])
          : seriesStyleKey
            ? `${seriesStyleKey}|${serializeKeyValue(p.row[xChannel.field])}`
            : serializeKeyValue(p.row[xChannel.field]);
        if (isSingleEndpoint && !isolated) {
          bucket.push({
            type: 'point',
            key: pointKey,
            cx: p.x,
            cy: p.y,
            r: ENDPOINT_DOT_RADIUS,
            fill: strokeColor,
            stroke: 'transparent',
            strokeWidth: 0,
            fillOpacity: 1,
            data: p.row,
            aria: { decorative: true },
          });
          continue;
        }
        const pointMark: PointMark = {
          type: 'point',
          ...(isolated && seriesStyleKey !== undefined ? { seriesKey: seriesStyleKey } : {}),
          key: pointKey,
          cx: p.x,
          cy: p.y,
          r: visible ? DEFAULT_POINT_RADIUS : 0,
          fill: hollow ? 'transparent' : pointColorStr,
          stroke: hollow ? pointColorStr : visible ? pointSeparator : 'transparent',
          strokeWidth: visible ? 1.5 : 0,
          fillOpacity: isTransparent && !isolated ? 0 : 1,
          data: p.row,
          aria: {
            label: `Data point: ${xChannel.field}=${typeof p.row[xChannel.field] === 'number' ? formatRawNumber(String(p.row[xChannel.field]), theme?.locale) : String(p.row[xChannel.field])}, ${yChannel.field}=${formatRawNumber(String(p.row[yChannel.field]), theme?.locale)}`,
          },
        };
        bucket.push(pointMark);
      }
    }
  }

  const allMarks = [...mutedMarks, ...highlightedMarks];

  // Dedupe series-level keys across all line marks
  const lineMarks = allMarks.filter((m): m is LineMark => m.type === 'line');
  const lineKeys = dedupeKeys(lineMarks.map((m) => m.key!));
  lineMarks.forEach((m, i) => {
    m.key = lineKeys[i];
  });

  // Dedupe point mark keys
  const pointMarks = allMarks.filter((m): m is PointMark => m.type === 'point');
  if (pointMarks.length > 0) {
    const pointKeys = dedupeKeys(pointMarks.map((m) => m.key ?? ''));
    pointMarks.forEach((m, i) => {
      m.key = pointKeys[i];
    });
  }

  return allMarks;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Get the midpoint numeric value of a field across rows (for sequential line stroke). */
function _getMidValue(rows: DataRow[], field: string): number {
  const values = rows.flatMap((row) => {
    const value = finiteNumber(row[field]);
    return value === undefined ? [] : [value];
  });
  if (values.length === 0) return 0;
  const sorted = values.sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

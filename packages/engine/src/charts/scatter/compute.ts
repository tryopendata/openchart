import { formatRawNumber } from '@opendata-ai/openchart-core';
/**
 * Scatter / bubble chart mark computation.
 *
 * Takes a normalized chart spec with resolved scales and produces
 * PointMark[] for rendering scatter plots. Axes can be any field type.
 * Optional size encoding produces area-proportional bubbles via sqrt
 * scaling, and color encoding groups points by category.
 */

import type {
  Encoding,
  FieldType,
  GradientDef,
  LayoutStrategy,
  MarkAria,
  PointMark,
  Rect,
  ResolvedTheme,
} from '@opendata-ai/openchart-core';
import type { ScaleBand, ScaleLinear, ScalePoint, ScaleTime } from 'd3-scale';
import { buildSizeScale, SIZE_SCALE_DEFAULTS } from '../../compile/size-scale';
import { dedupeKeys, serializeKeyValue } from '../../compiler/keys';
import type { NormalizedChartSpec } from '../../compiler/types';
import { finiteNumber } from '../../data/finite-number';
import type { ResolvedScales } from '../../layout/scales';
import { getColor, getSequentialColor, resolveKnockoutColor } from '../utils';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_POINT_RADIUS = 5;

/** Knockout separator stroke width around each dot. */
const POINT_STROKE_WIDTH = 1.5;

/** Above this many points in a layer, overplotting needs the extra fill
 *  transparency to stay readable as density. */
const DENSE_LAYER_POINTS = 200;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Default point fill opacity for a layer of `pointCount` points: near-solid below 200,
 * more transparent at or above it so overplotting still reads as density.
 */
export function pointFillOpacity(pointCount: number): number {
  return pointCount < DENSE_LAYER_POINTS ? 0.85 : 0.6;
}

/** Resolve a data value to a pixel position based on channel type and scale. */
function resolvePosition(
  value: unknown,
  channelType: FieldType,
  scale:
    | ScaleLinear<number, number>
    | ScaleTime<number, number>
    | ScaleBand<string>
    | ScalePoint<string>,
): number | undefined {
  if (value == null) return undefined;
  switch (channelType) {
    case 'nominal':
    case 'ordinal': {
      const s = String(value);
      if ('bandwidth' in scale && typeof scale.bandwidth === 'function') {
        const bw = (scale as ScaleBand<string>).bandwidth();
        const pos = (scale as ScaleBand<string>)(s);
        if (pos === undefined) return undefined;
        // ScalePoint has bandwidth() === 0; ScaleBand has > 0.
        return bw > 0 ? pos + bw / 2 : pos;
      }
      return (scale as ScalePoint<string>)(s);
    }
    case 'temporal': {
      const px = (scale as ScaleTime<number, number>)(new Date(value as string | number));
      return Number.isNaN(px) ? undefined : px;
    }
    default: {
      const number = finiteNumber(value);
      if (number === undefined) return undefined;
      const position = (scale as ScaleLinear<number, number>)(number);
      return Number.isFinite(position) ? position : undefined;
    }
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Compute scatter/bubble marks from a normalized chart spec.
 *
 * Axes accept any field type: quantitative (linear), temporal (time),
 * nominal/ordinal (band or point scale). Optional size encoding maps a
 * data field to point radius using sqrt scale (area-proportional).
 * Optional color encoding groups points by category with distinct colors.
 */
export function computeScatterMarks(
  spec: NormalizedChartSpec,
  scales: ResolvedScales,
  _chartArea: Rect,
  _strategy: LayoutStrategy,
  theme?: ResolvedTheme,
): PointMark[] {
  const encoding = spec.encoding as Encoding;
  const xChannel = encoding.x;
  const yChannel = encoding.y;

  if (!xChannel || !yChannel || !scales.x || !scales.y) {
    return [];
  }

  const xScale = scales.x.scale as
    | ScaleLinear<number, number>
    | ScaleTime<number, number>
    | ScaleBand<string>
    | ScalePoint<string>;
  const yScale = scales.y.scale as
    | ScaleLinear<number, number>
    | ScaleTime<number, number>
    | ScaleBand<string>
    | ScalePoint<string>;
  const xType = xChannel.type;
  const yType = yChannel.type;

  const colorEnc = encoding.color && 'field' in encoding.color ? encoding.color : undefined;
  const isSequentialColor = colorEnc?.type === 'quantitative';
  const colorField = colorEnc?.field;
  const sizeEnc = encoding.size && 'field' in encoding.size ? encoding.size : undefined;
  const sizeField = sizeEnc?.field;

  // Bubbles: sqrt so perceived magnitude tracks disc *area*. Author overrides
  // (`encoding.size.scale.{domain,range}`) and the degenerate-domain fallback
  // live in the shared builder, which the size legend also calls so the key and
  // the marks can never resolve different scales.
  const resolvedSize = buildSizeScale(sizeEnc, spec.data, SIZE_SCALE_DEFAULTS.point);
  const sizeScale = resolvedSize?.scale;

  // Mark-level constants (VL-aligned "Default fill/size/opacity"). These apply
  // only when the matching encoding channel isn't a data field: a constant
  // `mark.fill` colors every point, `mark.size` sets a constant radius. Without
  // this, layered scatters (a dim background layer + a highlighted layer) can't
  // set per-layer color/size and all points collapse to the default blue.
  const constFill = spec.markDef.fill;
  const constSize = spec.markDef.size;

  // Default point separator stroke. The classic white halo reads as a bright
  // grid of rings on a dark canvas, so match the stroke to the resolved theme
  // background when it's opaque enough to sit behind the dots (dark mode ->
  // dark stroke). A non-opaque background ('transparent', 'none', alpha-zero
  // rgba) keeps the white halo: it has no color of its own to match, and
  // passing a value like 'none' through as a stroke is worse than cosmetic --
  // canvas silently ignores invalid strokeStyle assignments and keeps painting
  // with whatever color was set last.
  const defaultStroke = resolveKnockoutColor(theme);

  // A knockout stroke at 1.5px separates touching dots, which lets the fill
  // run near-solid without overplotting turning into mush. Dense layers still
  // need the extra transparency to show pile-up.
  const defaultFillOpacity = pointFillOpacity(spec.data.length);

  const keyEnc = encoding.key && 'field' in encoding.key ? encoding.key : undefined;
  const keyField = keyEnc?.field;
  const marks: PointMark[] = [];

  for (const row of spec.data) {
    const rawX = row[xChannel.field];
    const rawY = row[yChannel.field];

    const cx = resolvePosition(rawX, xType, xScale);
    const cy = resolvePosition(rawY, yType, yScale);

    if (cx === undefined || cy === undefined) continue;

    const category = colorField && !isSequentialColor ? String(row[colorField] ?? '') : undefined;
    let color: string | GradientDef;
    if (isSequentialColor && colorField) {
      const value = finiteNumber(row[colorField]);
      color =
        value !== undefined ? getSequentialColor(scales, value) : getColor(scales, '__default__');
    } else if (colorField) {
      color = getColor(scales, category ?? '__default__');
    } else {
      // No color field: honor a constant mark.fill, else the default series color.
      color = constFill ?? getColor(scales, '__default__');
    }

    let radius = constSize != null ? constSize : DEFAULT_POINT_RADIUS;
    if (sizeField) {
      const sizeValue = finiteNumber(row[sizeField]);
      if (sizeValue === undefined) continue;
      if (sizeScale) radius = sizeScale(sizeValue);
    }
    if (!Number.isFinite(radius) || radius < 0) continue;

    const labelParts = [
      `${xChannel.field}=${typeof rawX === 'number' || xChannel.type === 'quantitative' ? formatRawNumber(String(rawX), theme?.locale) : String(rawX)}`,
      `${yChannel.field}=${typeof rawY === 'number' || yChannel.type === 'quantitative' ? formatRawNumber(String(rawY), theme?.locale) : String(rawY)}`,
    ];
    if (category)
      labelParts.push(
        `${colorField}=${typeof row[colorField ?? ''] === 'number' ? formatRawNumber(String(row[colorField ?? '']), theme?.locale) : category}`,
      );
    if (sizeField && row[sizeField] != null) {
      labelParts.push(`${sizeField}=${formatRawNumber(String(row[sizeField]), theme?.locale)}`);
    }

    const aria: MarkAria = {
      label: `Data point: ${labelParts.join(', ')}`,
    };

    marks.push({
      type: 'point',
      cx,
      cy,
      r: radius,
      fill: color,
      stroke: spec.markDef.stroke ?? defaultStroke,
      strokeWidth: spec.markDef.strokeWidth ?? POINT_STROKE_WIDTH,
      fillOpacity: spec.markDef.opacity ?? defaultFillOpacity,
      ...(category ? { seriesKey: category } : {}),
      data: row as Record<string, unknown>,
      aria,
    });
  }

  // Stamp keys: encoding.key field when set, else seriesKey|x composite
  const rawKeys = marks.map((m) => {
    if (keyField) return serializeKeyValue(m.data[keyField]);
    const cat = colorField ? String(m.data[colorField] ?? '') : '';
    const xVal = serializeKeyValue(m.data[xChannel.field]);
    return cat ? `${cat}|${xVal}` : xVal;
  });
  const keys = dedupeKeys(rawKeys);
  for (let i = 0; i < marks.length; i++) {
    marks[i].key = keys[i];
  }

  return marks;
}

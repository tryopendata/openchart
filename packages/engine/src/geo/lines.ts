/**
 * Compiles a map `lines` layer into flow line marks: places each row's two
 * ends (coordinates or region anchors), resolves width and fill color, builds
 * each path through `line-geometry`, and reports rows it could not draw. The
 * map compiler calls `resolveLineScales` before planning the frame (keys need
 * the scales) and `placeLineMarks` once the projection is fitted.
 */

import type {
  CompileWarning,
  DataRow,
  EncodingChannel,
  FieldMetadata,
  GeoMapLineMark,
  GeoMapLinesLayer,
  ResolvedTheme,
  TooltipContent,
  TooltipField,
} from '@opendata-ai/openchart-core';
import { buildD3Formatter, formatNumber } from '@opendata-ai/openchart-core';
import { resolveKnockoutColor } from '../charts/utils';
import { buildSizeScale, type ResolvedSizeScale, SIZE_SCALE_DEFAULTS } from '../compile/size-scale';
import { finiteNumber } from '../data/finite-number';
import {
  type MapColorScale,
  mapColorPaint,
  resolveMapColorScale,
  warnLineColorOptions,
} from './color-scale';
import type { LabelProjection } from './label-geometry';
import { type BundleInput, bundleLines } from './line-bundles';
import {
  createClippedLineProjector,
  lineEndChannels,
  lineEndText,
  lineSizeValue,
  lineValueText,
  resolveLineEnds,
} from './line-ends';
import {
  arcCubic,
  cubicLineGeometry,
  cubicPath,
  flowShapeFromPath,
  flowStartWidth,
  greatCircleLineGeometry,
  type LinePathGeometry,
  lineMarkBounds,
  type ScreenPoint,
  straightLineGeometry,
  ZERO_LENGTH_EPSILON,
} from './line-geometry';

/** What resolving a lines layer's scales needs; available before the map frame is planned. */

/** Px each line end stops short of its anchor, so lines meeting at a hub don't merge. */
const LINE_END_GAP = 2.5;

/** Stroke width of every line when the layer has no `size` channel. */
const UNSIZED_LINE_WIDTH = 2;
export interface LineScaleContext {
  theme: ResolvedTheme;
  locale?: string;
  fields?: Record<string, FieldMetadata>;
  /** Dev mode, for the color-option warnings `warnLineColorOptions` emits. */
  dev?: boolean;
}

/** How line strokes are colored, carrying what a color key needs. */
export type LineColorResolution =
  | { kind: 'fixed'; color: string }
  | {
      kind: 'categorical';
      channel: EncodingChannel;
      /** Categories in key order. */
      categories: string[];
      /** Color per category. */
      colors: Map<string, string>;
    }
  | {
      kind: 'continuous';
      channel: EncodingChannel;
      scale: MapColorScale;
      /** Finite color values seen, for the key's domain. */
      values: number[];
    };

/** A lines layer's stroke width and color scales, shared by the marks and the keys. */
export interface LineScales {
  /** The stroke width scale, or null without a `size` channel. */
  widthScale: ResolvedSizeScale | null;
  /** A zero-based scale can have a nonzero domain even if all rows are the same size. */
  sizeVaries: boolean;
  color: LineColorResolution;
  /** Color-option and scale warnings. */
  warnings: CompileWarning[];
}

/** What placing line marks needs from the map, once its primary projection is fitted. */
export interface LineLayerContext {
  /** The primary view's projection, already fitted. */
  projection: LabelProjection;
  /** True for `projection: 'identity'` (planar coordinates): great circles fall back to straight. */
  planar: boolean;
  /**
   * True for composite projections (`albersUsa`) that draw Alaska and Hawaii
   * with their own sub-projections: a sampled great circle would jump between
   * them, so great circles fall back to arcs.
   */
  composite?: boolean;
  /** Features drawn in the primary view; `feature`/`feature2` match against these only. */
  features: GeoJSON.Feature[];
  /** The map's `geo.idField`. */
  idField: string;
  /**
   * True for a lon/lat end that falls in a region moved out of the primary view
   * (an inset with `removeFromMain`): such a line is unplaced, as points are removed.
   */
  isRemovedLocation: (lonLat: [number, number]) => boolean;
  /** True when the map has `geo.insets`: adds the `MAP_LINES_VIEWS` warning. */
  hasInsets: boolean;
  /** After refitting, exclude marks whose pixel-sized stroke still cannot fit. */
  fittedViewport?: { width: number; height: number };
  theme: ResolvedTheme;
  locale?: string;
  fields?: Record<string, FieldMetadata>;
}

/** Placed line marks for the primary view. */
export interface PlacedLines {
  /** Drawable marks, widest first, `animationIndex` in draw order. */
  marks: GeoMapLineMark[];
  /** Placement warnings, including curve and bundling fallbacks. */
  warnings: CompileWarning[];
}

/**
 * Resolve the width and color scales of a lines layer from its rows. Needs no
 * projection, so the map compiler can size line keys before planning the frame.
 */
export function resolveLineScales(layer: GeoMapLinesLayer, ctx: LineScaleContext): LineScales {
  const { size, color, data } = layer;
  const sizeRows = size ? data.filter((row) => lineSizeValue(row?.[size.field]) !== undefined) : [];
  const sizeRange = size?.scale?.range;
  const widthChannel =
    size?.scale &&
    sizeRange !== undefined &&
    (!Array.isArray(sizeRange) ||
      sizeRange.length !== 2 ||
      [...sizeRange].some(
        (width) => typeof width !== 'number' || !Number.isFinite(width) || width < 0,
      ))
      ? { ...size, scale: { ...size.scale, range: undefined } }
      : size;
  const widthScale = buildSizeScale(widthChannel, sizeRows, {
    ...SIZE_SCALE_DEFAULTS.mapLine,
    zeroBased: true,
  });
  const firstSize = size ? lineSizeValue(sizeRows[0]?.[size.field]) : undefined;
  const sizeVaries = !!size && sizeRows.some((row) => lineSizeValue(row[size.field]) !== firstSize);
  const warnings: CompileWarning[] = [];
  const palette = ctx.theme.colors.categorical.length
    ? ctx.theme.colors.categorical
    : [ctx.theme.colors.text];
  if (!color || 'value' in color) {
    return {
      widthScale,
      sizeVaries,
      color: { kind: 'fixed', color: color?.value ?? palette[0] },
      warnings,
    };
  }
  if (data.length) warnLineColorOptions(color, ctx.dev, warnings);
  if (color.type === 'quantitative') {
    const values = data.flatMap((row) => {
      const value = finiteNumber(row?.[color.field]);
      return value === undefined ? [] : [value];
    });
    const domain = color.scale?.domain;
    const channel =
      color.scale?.type === 'threshold' &&
      (!Array.isArray(domain) ||
        [...domain].some((value) => typeof value !== 'number' || !Number.isFinite(value)))
        ? { ...color, scale: { ...color.scale, domain: undefined } }
        : color;
    const scale = resolveMapColorScale(values, channel, ctx.theme, 'quantile', warnings);
    return {
      widthScale,
      sizeVaries,
      color: scale
        ? { kind: 'continuous', channel, scale, values }
        : { kind: 'fixed', color: lineNeutral(ctx.theme) },
      warnings,
    };
  }
  const categories = new Set<string>();
  const domain = color.scale?.domain;
  for (const value of Array.isArray(domain) ? domain : []) {
    const category = lineValueText(value);
    if (category !== undefined) categories.add(category);
  }
  for (const row of data) {
    const value = row?.[color.field];
    const category = value == null ? undefined : lineValueText(value);
    if (category !== undefined) categories.add(category);
  }
  const authored = Array.isArray(color.scale?.range) ? [...color.scale.range] : [];
  const range =
    authored.length && authored.every((entry) => typeof entry === 'string') ? authored : palette;
  const colors = new Map(
    [...categories].map((category, index) => [category, range[index % range.length]]),
  );
  return {
    widthScale,
    sizeVaries,
    color: { kind: 'categorical', channel: color, categories: [...categories], colors },
    warnings,
  };
}

function lineNeutral(theme: ResolvedTheme): string {
  return theme.colors.mapNoDataFill ?? theme.colors.neutral[100];
}

function linePaint(
  color: LineColorResolution,
  theme: ResolvedTheme,
): (row: GeoMapLineMark['data']) => string {
  if (color.kind === 'fixed') return () => color.color;
  const field = color.channel.field;
  if (color.kind === 'categorical') {
    return (row) => {
      const raw = row?.[field];
      const category = raw == null ? undefined : lineValueText(raw);
      return (
        (category === undefined ? undefined : color.colors.get(category)) ??
        theme.colors.categorical[0] ??
        theme.colors.text
      );
    };
  }
  const paint = mapColorPaint(color.scale);
  return (row) => {
    const value = finiteNumber(row?.[field]);
    return value === undefined ? lineNeutral(theme) : paint(value);
  };
}

function gappedLineEnds(a: ScreenPoint, b: ScreenPoint, chord: number) {
  const gap = chord > 4 * LINE_END_GAP ? LINE_END_GAP : 0;
  const fraction = gap / chord;
  return {
    gap,
    start: { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction },
    end: { x: b.x - (b.x - a.x) * fraction, y: b.y - (b.y - a.y) * fraction },
  };
}

/**
 * Place a lines layer in the primary view. Never throws on data: rows that
 * can't be drawn are dropped and reported in one `UNPLACED_LINES` warning.
 */
export function placeLineMarks(
  layer: GeoMapLinesLayer,
  scales: LineScales,
  ctx: LineLayerContext,
): PlacedLines {
  const marks: GeoMapLineMark[] = [];
  const warnings: CompileWarning[] = [];
  const requestedCurve = layer.curve ?? 'arc';
  const bundle = layer.bundle === true && requestedCurve === 'arc';
  if (layer.bundle === true && !bundle) {
    warnings.push({
      code: 'LINE_BUNDLE_IGNORED',
      message: 'Flow lines can only bundle with the arc curve.',
      context: { curve: requestedCurve },
    });
  }
  if (!layer.data.length) return { marks, warnings };
  if (ctx.hasInsets)
    warnings.push({
      code: 'MAP_LINES_VIEWS',
      message:
        'Flow lines draw on the primary map only. Ends in regions moved to insets are omitted.',
    });
  let curve = requestedCurve;
  if (curve === 'great-circle' && ctx.composite) {
    curve = 'arc';
    warnings.push({
      code: 'LINE_CURVE_FALLBACK',
      message:
        'Flow lines use arcs with the albersUsa projection, which draws Alaska and Hawaii apart from the lower 48.',
      context: { curve: 'great-circle', projection: 'albersUsa' },
    });
  } else if (curve === 'great-circle' && ctx.planar) {
    curve = 'straight';
    warnings.push({
      code: 'LINE_CURVE_FALLBACK',
      message:
        'Flow lines use straight paths with the identity projection, which has no geographic coordinates.',
      context: { curve: 'great-circle', projection: 'identity' },
    });
  }
  const {
    channels: [from, to],
    starts,
    ends,
    project,
    lonLat,
  } = resolveLineEnds(layer, ctx);
  const projectGreatCircle =
    curve === 'great-circle' ? createClippedLineProjector(ctx.projection) : undefined;
  const keys = new Set<string>();
  const suffixes = new Map<string, number>();
  const dropped = new Set<string>();
  const placements: Array<
    BundleInput & {
      row: GeoMapLineMark['data'];
      size: number | undefined;
      a: ScreenPoint;
      b: ScreenPoint;
      origin?: [number, number];
      destination?: [number, number];
    }
  > = [];
  const paint = linePaint(scales.color, ctx.theme);
  const casing = resolveKnockoutColor(ctx.theme);
  const formatSize =
    buildD3Formatter(
      typeof layer.size?.format === 'string' ? layer.size.format : undefined,
      ctx.locale,
    ) ?? ((value: number) => formatNumber(value, ctx.locale));
  for (const [index, row] of layer.data.entries()) {
    const baseKey =
      (layer.key && row?.[layer.key.field] != null
        ? lineValueText(row[layer.key.field])
        : undefined) ?? `${lineEndText(row, from, ',')}|${lineEndText(row, to, ',')}`;
    let key = baseKey;
    let suffix = suffixes.get(baseKey) ?? 2;
    while (keys.has(key)) key = `${baseKey}#${suffix++}`;
    keys.add(key);
    suffixes.set(baseKey, suffix);

    const start = starts[index];
    const end = ends[index];
    const a = project(start);
    const b = project(end);
    const size = layer.size ? lineSizeValue(row?.[layer.size.field]) : undefined;
    const chord = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : NaN;
    if (
      !start ||
      !end ||
      !a ||
      !b ||
      !Number.isFinite(chord) ||
      chord <= ZERO_LENGTH_EPSILON ||
      (layer.size && size === undefined)
    ) {
      dropped.add(key);
      continue;
    }
    const strokeWidth =
      size === undefined
        ? UNSIZED_LINE_WIDTH
        : (scales.widthScale?.scale(size) ?? SIZE_SCALE_DEFAULTS.mapLine.range[0]);
    if (!Number.isFinite(strokeWidth) || strokeWidth < 0) {
      dropped.add(key);
      continue;
    }
    // Pull both ends off the anchor so lines meeting at a hub stay apart.
    placements.push({
      row,
      key,
      size,
      strokeWidth,
      a,
      b,
      startAnchor: from.feature ? lineEndText(row, from) : a,
      endAnchor: to.feature ? lineEndText(row, to) : b,
      ...gappedLineEnds(a, b, chord),
      origin: projectGreatCircle ? lonLat(start, a) : undefined,
      destination: projectGreatCircle ? lonLat(end, b) : undefined,
    });
  }

  const cubics = bundle ? bundleLines(placements) : undefined;
  for (const [index, placement] of placements.entries()) {
    const { row, key, size, strokeWidth, a, b, start, end, origin, destination } = placement;
    const arrow = layer.arrow === true;
    const cubic = cubics?.[index];
    let geometry: LinePathGeometry | null;
    if (projectGreatCircle && origin && destination) {
      // The compiled mark needs both endpoints. Its interior can be clipped.
      geometry =
        projectGreatCircle(origin) && projectGreatCircle(destination)
          ? greatCircleLineGeometry(origin, destination, projectGreatCircle)
          : null;
    } else {
      geometry =
        curve === 'straight'
          ? straightLineGeometry(start, end)
          : cubicLineGeometry(...(cubic?.cubic ?? arcCubic(start, end)));
    }
    if (!geometry || !Number.isFinite(geometry.length)) {
      dropped.add(key);
      continue;
    }
    const startWidth = strokeWidth === 0 ? 0 : flowStartWidth(strokeWidth);
    const shape = flowShapeFromPath(geometry.centerline, { width: strokeWidth, startWidth, arrow });
    if (strokeWidth > 0 && !shape.shape) {
      dropped.add(key);
      continue;
    }
    const label = `${lineEndText(row, from)} to ${lineEndText(row, to)}`;
    const mark: GeoMapLineMark = {
      type: 'map-line',
      ...geometry,
      ...shape,
      startWidth,
      arrow,
      curve,
      key,
      data: row,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      stroke: paint(row),
      strokeWidth,
      ...(cubic?.bundled ? { bundled: true } : {}),
      strokeOpacity: layer.opacity ?? 0.85,
      casing,
      aria: { label: size === undefined ? label : `${label}: ${formatSize(size)}` },
      animationIndex: 0,
    };
    if (ctx.fittedViewport) {
      const { x, y, width, height } = lineMarkBounds(mark);
      if (
        x < -1e-7 ||
        y < -1e-7 ||
        x + width > ctx.fittedViewport.width + 1e-7 ||
        y + height > ctx.fittedViewport.height + 1e-7
      ) {
        dropped.add(key);
        continue;
      }
    }
    marks.push(mark);
  }
  if (dropped.size) {
    const examples = [...keys].filter((key) => dropped.has(key)).slice(0, 5);
    const remaining =
      dropped.size > examples.length ? ` (and ${dropped.size - examples.length} more)` : '';
    warnings.push({
      code: 'UNPLACED_LINES',
      message: `${dropped.size} flow line row(s) could not be drawn. Keys: ${examples.join(', ')}${remaining}.`,
      context: { count: dropped.size, keys: examples },
    });
  }
  marks.sort((a, b) => b.strokeWidth - a.strokeWidth);
  for (const [index, mark] of marks.entries()) mark.animationIndex = index;
  return { marks, warnings };
}

interface EdgeInsets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function bundleFitAllowance(mark: GeoMapLineMark) {
  if (!mark.bundled || !mark.cubic) return undefined;
  const a = { x: mark.x1, y: mark.y1 };
  const b = { x: mark.x2, y: mark.y2 };
  const { start, end } = gappedLineEnds(a, b, Math.hypot(b.x - a.x, b.y - a.y));
  // A shorter projected chord can leave the bundle after fitting. Reserve
  // room for that arc as well as the pixel-sized offsets of the current trunk.
  const centerline = cubicPath(arcCubic(start, end));
  const arc = flowShapeFromPath(centerline, {
    width: mark.strokeWidth,
    startWidth: mark.startWidth,
    arrow: mark.arrow,
  });
  return {
    bounds: lineMarkBounds({ shape: arc.shape, centerline }),
    decoration: lineDecorationAllowance(mark.strokeWidth, arc.head),
    offset: Math.hypot(mark.cubic[0].x - start.x, mark.cubic[0].y - start.y),
  };
}

function lineDecorationAllowance(width: number, head: GeoMapLineMark['head']): number {
  const halfWidth = head ? Math.hypot(head[0].x - head[2].x, head[0].y - head[2].y) / 2 : width / 2;
  return halfWidth + 1;
}

/** Fit the current viewport plus line overflow together, preserving the map's aspect ratio. */
export function linePaddedInset(
  marks: GeoMapLineMark[],
  width: number,
  height: number,
  pointInset: number | EdgeInsets,
): EdgeInsets | undefined {
  let left = 0;
  let top = 0;
  let right = width;
  let bottom = height;
  let lineMargin = 0;
  for (const mark of marks) {
    const bounds = lineMarkBounds(mark);
    const allowance = bundleFitAllowance(mark);
    const plain = allowance?.bounds ?? bounds;
    left = Math.min(left, bounds.x, plain.x);
    top = Math.min(top, bounds.y, plain.y);
    right = Math.max(right, bounds.x + bounds.width, plain.x + plain.width);
    bottom = Math.max(bottom, bounds.y + bounds.height, plain.y + plain.height);
    const decoration = Math.max(
      lineDecorationAllowance(mark.strokeWidth, mark.head),
      allowance?.decoration ?? 0,
    );
    lineMargin = Math.max(lineMargin, decoration + (allowance?.offset ?? 0));
  }
  if (left === 0 && top === 0 && right === width && bottom === height) return undefined;

  const inset =
    typeof pointInset === 'number'
      ? { left: pointInset, top: pointInset, right: pointInset, bottom: pointInset }
      : pointInset;
  // Strokes, arrow sizes and points are pixel-sized after the refit. Keep room
  // for their unscaled share, and a pixel for the recomputed feature anchors.
  const margin = Math.min(
    Math.max(lineMargin, inset.left, inset.right, inset.top, inset.bottom),
    width / 4,
    height / 4,
  );
  const spanX = right - left + 2;
  const spanY = bottom - top + 2;
  const scale = Math.min(
    (width - 2 * margin) / (spanX - 2 * margin),
    (height - 2 * margin) / (spanY - 2 * margin),
  );
  const x = (width - spanX * scale) / 2 - (left - 1) * scale;
  const y = (height - spanY * scale) / 2 - (top - 1) * scale;
  return {
    left: x + scale * inset.left,
    top: y + scale * inset.top,
    right: width - x - scale * (width - inset.right),
    bottom: height - y - scale * (height - inset.bottom),
  };
}

/** Add tooltip descriptors and return the table rows for the drawn flows. */
export function buildLineDescriptors(
  lines: GeoMapLinesLayer | undefined,
  lineMarks: readonly GeoMapLineMark[],
  formatOverlayValue: (channel: EncodingChannel, value: unknown) => string,
  tooltipDescriptors: Map<string, TooltipContent>,
): string[][] {
  const lineTableRows: string[][] = [];
  if (lines && lineMarks.length) {
    const ends = lineEndChannels(lines);
    const colorChannel = lines.color && 'field' in lines.color ? lines.color : undefined;
    const fixedColor = lines.color && 'value' in lines.color ? lines.color.value : '';
    const tooltipChannels =
      lines.tooltip && (Array.isArray(lines.tooltip) ? lines.tooltip : [lines.tooltip]);
    const tooltipField = (
      row: DataRow,
      channel: EncodingChannel,
      source: string,
    ): TooltipField | undefined => {
      const raw = row[channel.field];
      const value =
        channel.type === 'quantitative'
          ? formatOverlayValue(channel, raw)
          : raw == null
            ? undefined
            : lineValueText(raw);
      if (value === undefined) return undefined;
      return {
        label: channel.title ?? channel.field,
        role: 'value',
        source: { field: channel.field, channel: source },
        value,
      };
    };
    for (const { data, key } of lineMarks) {
      const [start, end] = ends.map((channel) => lineEndText(data, channel));
      const size = lines.size && tooltipField(data, lines.size, 'size');
      const color = colorChannel && tooltipField(data, colorChannel, 'color');
      lineTableRows.push([start, end, size?.value ?? '', color?.value ?? fixedColor]);
      const defaultFields: Array<TooltipField | undefined> = [
        ...ends.map(
          ({ feature }, index): TooltipField => ({
            label: feature?.title ?? (index === 0 ? 'Start' : 'End'),
            value: index === 0 ? start : end,
            role: 'value',
            ...(feature
              ? { source: { field: feature.field, channel: index === 0 ? 'feature' : 'feature2' } }
              : {}),
          }),
        ),
        size,
        color,
      ];
      const fields = (
        tooltipChannels
          ? tooltipChannels.map((channel) => tooltipField(data, channel, 'tooltip'))
          : defaultFields
      ).filter((field) => field !== undefined);
      tooltipDescriptors.set(`line:${key}`, { fields });
    }
  }
  return lineTableRows;
}

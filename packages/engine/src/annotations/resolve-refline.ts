/**
 * Reference line annotation resolver: creates a horizontal or vertical
 * reference line at a data value with optional label.
 */

import type {
  Point,
  Rect,
  RefLineAnnotation,
  ResolvedAnnotation,
  ResolvedLabel,
  ThemeColors,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import type { ResolvedScales, ResolvedScaleType } from '../layout/scales';
import {
  DARK_MUTED_TEXT_FILL,
  DARK_REFLINE_STROKE,
  DEFAULT_REFLINE_DASH,
  DOTTED_REFLINE_DASH,
  DOTTED_REFLINE_WIDTH,
  LIGHT_MUTED_TEXT_FILL,
  LIGHT_REFLINE_STROKE,
} from './constants';
import { type AnnotationMeasureTextFn, applyOffset, heuristicMeasure } from './geometry';
import { annotationBlockBounds } from './move';
import { resolvePosition } from './position';
import { makeAnnotationLabelStyle } from './resolve-text';

function ruleStroke(annotation: RefLineAnnotation, scale?: ResolvedScaleType) {
  const quantitative =
    scale === 'linear' ||
    scale === 'log' ||
    scale === 'pow' ||
    scale === 'sqrt' ||
    scale === 'symlog';
  const style = annotation.style ?? (quantitative ? 'dotted' : 'solid');
  const strokeWidth = annotation.strokeWidth ?? 1;
  if (Array.isArray(annotation.strokeDash) && annotation.strokeDash.length > 0)
    return { strokeWidth, strokeDasharray: annotation.strokeDash.join(' ') };
  if (style === 'dotted')
    return {
      strokeWidth: annotation.strokeWidth ?? DOTTED_REFLINE_WIDTH,
      strokeDasharray: DOTTED_REFLINE_DASH,
      strokeLinecap: 'round' as const,
    };
  return { strokeWidth, strokeDasharray: style === 'dashed' ? DEFAULT_REFLINE_DASH : undefined };
}

function labelInk(
  spec: RefLineAnnotation,
  stroke: string,
  isDark: boolean,
  colors?: ThemeColors,
  authored?: ThemeConfig['colors'],
) {
  if (spec.stroke) return spec.stroke;
  const ink = Array.isArray(authored) ? undefined : authored;
  // Themes with a single rule color use it for the name as well.
  if (ink?.annotationRule && !ink.annotationLabel) return stroke;
  if (spec.labelAnchor !== undefined || ink?.annotationLabel)
    return colors?.annotationLabel ?? stroke;
  return colors?.annotationMuted ?? (isDark ? DARK_MUTED_TEXT_FILL : LIGHT_MUTED_TEXT_FILL);
}

// Authored offsets are relative to these inside positions, including a pin from the lane.
function insidePosition(spec: RefLineAnnotation, start: Point, end: Point) {
  const anchor = spec.labelAnchor;
  const placement = spec.labelPlacement;
  const horizontal = spec.y !== undefined;
  const atStart = placement
    ? placement === 'start' || (!horizontal && placement !== 'end')
    : horizontal
      ? anchor === 'left'
      : anchor !== 'bottom';
  const point = atStart ? start : end;
  const growsRight = horizontal ? atStart : anchor !== 'right';
  const below = horizontal ? anchor === 'bottom' : atStart;
  const delta = applyOffset({ dx: growsRight ? 4 : -4, dy: below ? 14 : -4 }, spec.labelOffset);
  return {
    x: point.x + delta.dx,
    y: point.y + delta.dy,
    textAnchor: growsRight ? ('start' as const) : ('end' as const),
  };
}

function ruleGeometry(spec: RefLineAnnotation, scales: ResolvedScales, area: Rect) {
  if (spec.y !== undefined) {
    const y = resolvePosition(spec.y, scales.y);
    if (y === null) return null;
    return { start: { x: area.x, y }, end: { x: area.x + area.width, y } };
  }
  if (spec.x === undefined) return null;
  const x = resolvePosition(spec.x, scales.x);
  if (x === null) return null;
  return { start: { x, y: area.y }, end: { x, y: area.y + area.height } };
}

/** Resolve rule geometry, stroke and the inside label before automatic placement. */
export function resolveRefLineAnnotation(
  annotation: RefLineAnnotation,
  scales: ResolvedScales,
  chartArea: Rect,
  isDark: boolean,
  measure: AnnotationMeasureTextFn = heuristicMeasure,
  fontFamily?: string,
  colors?: ThemeColors,
  authored?: ThemeConfig['colors'],
): ResolvedAnnotation | null {
  const line = ruleGeometry(annotation, scales, chartArea);
  if (!line) return null;
  const scale = annotation.y !== undefined ? scales.y : scales.x;
  const stroke =
    annotation.stroke ??
    colors?.annotationRule ??
    (isDark ? DARK_REFLINE_STROKE : LIGHT_REFLINE_STROKE);
  let label: ResolvedLabel | undefined;
  if (annotation.label) {
    const { x, y, textAnchor } = insidePosition(annotation, line.start, line.end);
    const style = makeAnnotationLabelStyle(
      annotation.fontSize ?? 12,
      annotation.fontWeight ?? 400,
      labelInk(annotation, stroke, isDark, colors, authored),
      isDark,
      fontFamily,
    );
    style.textAnchor = textAnchor;
    label = { text: annotation.label, x, y, style, visible: true };
  }
  const resolved: ResolvedAnnotation = {
    type: 'refline',
    id: annotation.id,
    line,
    label,
    stroke,
    ...ruleStroke(annotation, scale?.type),
    opacity: annotation.opacity,
    zIndex: annotation.zIndex,
  };
  if (label) resolved.bounds = annotationBlockBounds(resolved, label, measure);
  return resolved;
}

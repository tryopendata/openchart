/** Project range edges and place the label before lane admission and collision fitting. */

import type {
  RangeAnnotation,
  Rect,
  ResolvedAnnotation,
  ResolvedLabel,
  ThemeColors,
} from '@opendata-ai/openchart-core';
import type { ResolvedScales } from '../layout/scales';
import {
  DARK_MUTED_TEXT_FILL,
  DARK_RANGE_FILL,
  DARK_TEXT_FILL,
  DEFAULT_RANGE_FILL,
  LANE_LABEL_GAP,
  LIGHT_MUTED_TEXT_FILL,
  LIGHT_TEXT_FILL,
} from './constants';
import { applyOffset } from './geometry';
import { resolvePosition, resolvePositionEdge } from './position';
import { defaultRangeOpacity, rangeLabelInk } from './range-paint';
import { makeAnnotationLabelStyle } from './resolve-text';

function rangeRect(
  annotation: RangeAnnotation,
  scales: ResolvedScales,
  chartArea: Rect,
): Rect | null {
  let x = chartArea.x;
  let y = chartArea.y;
  let width = chartArea.width;
  let height = chartArea.height;

  // Only band and point scales distinguish a column edge from its center.
  const extend = annotation.extendToEdges !== false;
  const resolveEdge = (
    value: string | number,
    scale: typeof scales.x,
    edge: 'start' | 'end',
  ): number | null =>
    extend ? resolvePositionEdge(value, scale, edge) : resolvePosition(value, scale);

  if (annotation.x1 !== undefined && annotation.x2 !== undefined) {
    const x1px = resolveEdge(annotation.x1, scales.x, 'start');
    const x2px = resolveEdge(annotation.x2, scales.x, 'end');
    if (x1px === null || x2px === null) return null;

    x = Math.min(x1px, x2px);
    width = Math.abs(x2px - x1px);
  }

  if (annotation.y1 !== undefined && annotation.y2 !== undefined) {
    const edges = [
      resolveEdge(annotation.y1, scales.y, 'start'),
      resolveEdge(annotation.y1, scales.y, 'end'),
      resolveEdge(annotation.y2, scales.y, 'start'),
      resolveEdge(annotation.y2, scales.y, 'end'),
    ];
    if (edges.some((edge) => edge === null)) return null;
    const positions = edges.filter((edge) => edge !== null);
    y = Math.min(...positions);
    height = Math.max(...positions) - y;
  }

  return { x, y, width, height };
}

/** Anchors and offsets use the original centered base so saved positions stay put. */
function pinnedPosition({ labelAnchor, labelOffset }: RangeAnnotation, rect: Rect) {
  const right = labelAnchor === 'right';
  const centered = labelAnchor !== 'left' && !right;
  const baseX = centered ? rect.x + rect.width / 2 : right ? rect.x + rect.width : rect.x;
  const { dx, dy } = applyOffset({ dx: centered ? 0 : right ? -4 : 4, dy: 14 }, labelOffset);
  const textAnchor = centered ? 'middle' : right ? 'end' : 'start';
  return { x: baseX + dx, y: rect.y + dy, textAnchor } as const;
}

function rangeLabel(
  annotation: RangeAnnotation,
  rect: Rect,
  fill: string,
  authored: boolean,
  isDark: boolean,
  fontFamily?: string,
  colors?: ThemeColors,
): ResolvedLabel | undefined {
  if (!annotation.label) return;
  const pinned = annotation.labelAnchor !== undefined || annotation.labelOffset !== undefined;
  const labelInk = colors?.annotationLabel ?? (isDark ? DARK_TEXT_FILL : LIGHT_TEXT_FILL);
  const muted = colors?.annotationMuted ?? (isDark ? DARK_MUTED_TEXT_FILL : LIGHT_MUTED_TEXT_FILL);
  const ink = pinned ? labelInk : authored ? rangeLabelInk(fill, labelInk) : muted;
  const style = makeAnnotationLabelStyle(
    annotation.fontSize ?? 12,
    annotation.fontWeight ?? 500,
    ink,
    isDark,
    fontFamily,
  );
  const { x, y, textAnchor } = pinned
    ? pinnedPosition(annotation, rect)
    : { x: rect.x + LANE_LABEL_GAP, y: rect.y + 16, textAnchor: 'start' as const };
  return { text: annotation.label, x, y, style: { ...style, textAnchor }, visible: true };
}

/** Resolve a range's band and inside label, or omit it when an edge cannot be projected. */
export function resolveRangeAnnotation(
  annotation: RangeAnnotation,
  scales: ResolvedScales,
  chartArea: Rect,
  isDark: boolean,
  fontFamily?: string,
  colors?: ThemeColors,
  rangeFillAuthored = false,
): ResolvedAnnotation | null {
  const rect = rangeRect(annotation, scales, chartArea);
  if (!rect) return null;
  // A blank fill supplies no paint, so use the same theme defaults as an omitted fill.
  const explicit = annotation.fill?.trim() ? annotation.fill : undefined;
  const fill =
    explicit ?? colors?.annotationRangeFill ?? (isDark ? DARK_RANGE_FILL : DEFAULT_RANGE_FILL);
  const authored = explicit !== undefined || rangeFillAuthored;
  return {
    type: 'range',
    id: annotation.id,
    rect,
    label: rangeLabel(annotation, rect, fill, authored, isDark, fontFamily, colors),
    fill,
    ...(annotation.fillPattern === 'hatch' && { fillPattern: annotation.fillPattern }),
    opacity: annotation.opacity ?? defaultRangeOpacity(fill, authored),
    stroke: annotation.stroke,
    zIndex: annotation.zIndex,
  };
}

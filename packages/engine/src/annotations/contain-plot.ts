/** Keep y reference lines, ranges and their labels off a top x axis. */
import type { Rect, ResolvedAnnotation } from '@opendata-ai/openchart-core';
import { LANE_LABEL_GAP } from './constants';
import type { AnnotationMeasureTextFn } from './geometry';
import { moveAnnotationBy } from './move';
import type { PlacementObstacle } from './placement';

/** Rounding a scale may leave between the end of its range and the plot edge. */
const EDGE_TOLERANCE = 0.5;

/** Everything above the plot, so automatic label placement looks for room below. */
export function bandAbovePlot(plot: Rect, figureWidth: number): PlacementObstacle {
  return { x: 0, y: 0, width: figureWidth, height: plot.y, kind: 'mark' };
}

/** Trim a range to the plot. Returns null when nothing of a range or line falls inside it. */
export function clipToPlot(
  annotation: ResolvedAnnotation,
  plot: Rect,
  measure: AnnotationMeasureTextFn,
): ResolvedAnnotation | null {
  const { line, rect, label } = annotation;
  const bottom = plot.y + plot.height;
  if (line)
    return line.start.y < plot.y - EDGE_TOLERANCE || line.start.y > bottom + EDGE_TOLERANCE
      ? null
      : annotation;
  if (!rect) return annotation;
  const y = Math.max(rect.y, plot.y);
  const height = Math.min(rect.y + rect.height, bottom) - y;
  if (height < 0 || (height === 0 && rect.height > 0)) return null;
  annotation.rect = { ...rect, y, height };
  // The label hangs from the top edge that is drawn.
  if (label && y !== rect.y) moveAnnotationBy(annotation, label, 0, y - rect.y, measure);
  return annotation;
}

/**
 * Bring a label that reaches above the plot back inside, under its own line when they would meet.
 * With `offset`, the label moves as far as it would without that authored offset, so the offset
 * counts from a place inside the plot.
 */
export function keepLabelInPlot(
  annotation: ResolvedAnnotation,
  plot: Rect,
  measure: AnnotationMeasureTextFn,
  offset = 0,
): void {
  const { label, bounds, line } = annotation;
  if (!label || !bounds || bounds.y - offset >= plot.y) return;
  const crossed = line && line.start.y < plot.y + bounds.height;
  const top = crossed ? line.start.y + LANE_LABEL_GAP : plot.y;
  moveAnnotationBy(annotation, label, 0, top - (bounds.y - offset), measure);
}

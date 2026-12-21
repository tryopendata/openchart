/** Match a callout endpoint to the marks in its plot. */
import type { Point, ResolvedAnnotation } from '@opendata-ai/openchart-core';
import type { AnnotationContext } from './compute';
import type { SeriesPath } from './mark-context';

const SERIES_REACH = 6;
const POINT_REACH = 0.5;
const RING_GAP = 3.5;

/** Clear the largest bubble when several observations share a center. */
export function scatterRingRadius(
  point: Point,
  marks: AnnotationContext['pointMarks'],
): number | undefined {
  if (!marks) return undefined;
  let radius = 0;
  for (const mark of marks) {
    if (Math.hypot(point.x - mark.x, point.y - mark.y) <= POINT_REACH)
      radius = Math.max(radius, mark.r);
  }
  return radius > 0 ? radius + RING_GAP : undefined;
}

function nearPath(point: Point, points: readonly Point[]): boolean {
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[i + 1] ?? a;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const projection = (point.x - a.x) * dx + (point.y - a.y) * dy;
    const t = lengthSquared ? Math.max(0, Math.min(1, projection / lengthSquared)) : 0;
    if (Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy) <= SERIES_REACH) return true;
  }
  return false;
}

/** A crossing or an unmatched endpoint keeps the open ring. */
export function seriesColorAt(point: Point, paths: readonly SeriesPath[]): string | undefined {
  let match: SeriesPath | undefined;
  for (const path of paths) {
    if (!nearPath(point, path.points)) continue;
    if (match) return undefined;
    match = path;
  }
  return match?.color;
}

/**
 * A default annotation dot on a point that already carries an endpoint marker
 * takes the marker's colors, so the two draw as one ring instead of two.
 */
export function adoptPointMarker(
  dot: NonNullable<ResolvedAnnotation['dot']>,
  markers: AnnotationContext['pointMarkers'],
): void {
  const marker = markers?.find((m) => Math.abs(m.x - dot.x) < 0.5 && Math.abs(m.y - dot.y) < 0.5);
  if (!marker) return;
  dot.fill = marker.fill;
  dot.stroke = marker.stroke;
}

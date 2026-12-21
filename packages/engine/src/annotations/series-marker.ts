/** Match the endpoint of a callout to one visible line or area boundary. */
import type { Point, ResolvedAnnotation } from '@opendata-ai/openchart-core';
import type { AnnotationContext } from './compute';
import type { SeriesPath } from './mark-context';

const SERIES_REACH = 6;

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

/** Slide automatic range labels along the top of their band when a line crosses the text. */
import type { Annotation, Point, Rect, ResolvedAnnotation } from '@opendata-ai/openchart-core';
import { detectCollision } from '@opendata-ai/openchart-core';
import type { AnnotationContext } from './compute';
import { NUDGE_PADDING } from './constants';
import { moveAnnotationBy } from './move';
import { obstaclePolyline, type PlacementObstacle } from './placement';

interface Span {
  left: number;
  right: number;
}

function projectSegment(a: Point, b: Point, top: number, bottom: number): Span | undefined {
  const start = a.y <= b.y ? a : b;
  const end = start === a ? b : a;
  if (end.y < top || start.y > bottom) return;
  const xAt = (y: number) => start.x + (end.x - start.x) * ((y - start.y) / (end.y - start.y));
  const x1 = start.y < top ? xAt(top) : start.x;
  const x2 = end.y > bottom ? xAt(bottom) : end.x;
  return { left: Math.min(x1, x2), right: Math.max(x1, x2) };
}

function lineSpans(bounds: Rect, obstacles: PlacementObstacle[]): Span[] {
  const spans: Span[] = [];
  const seen = new Set<NonNullable<ReturnType<typeof obstaclePolyline>>>();
  for (const obstacle of obstacles) {
    if (obstacle.kind !== 'line' || !sameRow(bounds, obstacle)) continue;
    const line = obstaclePolyline(obstacle);
    if (!line) {
      spans.push({ left: obstacle.x, right: obstacle.x + obstacle.width });
      continue;
    }
    if (seen.has(line)) continue;
    seen.add(line);
    // A steep segment can occupy just a sliver of its bucket at label height.
    const top = bounds.y - line.pad;
    const bottom = bounds.y + bounds.height + line.pad;
    for (let i = 1; i < line.points.length; i++) {
      const span = projectSegment(line.points[i - 1], line.points[i], top, bottom);
      if (span) spans.push(span);
    }
  }
  return spans;
}

function sameRow(bounds: Rect, obstacle: Rect): boolean {
  return obstacle.y < bounds.y + bounds.height && obstacle.y + obstacle.height > bounds.y;
}

/**
 * Merge the forbidden horizontal offsets. The interval containing zero
 * ends at the nearest clear position on each side of the original label.
 */
function nearestSlides(bounds: Rect, spans: Span[]): number[] {
  const blocked = spans
    .map(({ left, right }) => ({
      left: left - NUDGE_PADDING - bounds.width - bounds.x,
      right: right + NUDGE_PADDING - bounds.x,
    }))
    .sort((a, b) => a.left - b.left);
  let interval = blocked[0];
  for (const next of blocked.slice(1)) {
    if (next.left < interval.right) interval.right = Math.max(interval.right, next.right);
    else if (interval.right <= 0) interval = next;
    else break;
  }
  return [interval.left, interval.right].sort((a, b) => Math.abs(a) - Math.abs(b));
}

function fitsInside(bounds: Rect, plot: Rect, dx: number): boolean {
  const x = bounds.x + dx;
  return (
    x >= plot.x &&
    x + bounds.width <= plot.x + plot.width &&
    bounds.y >= plot.y &&
    bounds.y + bounds.height <= plot.y + plot.height
  );
}

/** Place unpinned range labels before callouts use their measured bounds as obstacles. */
export function fitRangeLabels(
  annotations: ResolvedAnnotation[],
  sources: Annotation[],
  { chartArea, obstacles, measure, referenceReserve }: AnnotationContext,
): void {
  for (const range of annotations) {
    const { label, bounds, rect } = range;
    if (range.type !== 'range' || !label || !bounds || !rect) continue;
    const source = sources[range.specIndex!];
    if (
      source.type !== 'range' ||
      source.labelOffset !== undefined ||
      source.labelAnchor !== undefined ||
      referenceReserve?.rows.some((row) => row.members.includes(range.specIndex!))
    )
      continue;
    if (!obstacles.some((o) => o.kind === 'line' && detectCollision(bounds, o))) continue;
    const spans = lineSpans(bounds, obstacles);
    if (!spans.some((s) => s.left < bounds.x + bounds.width && s.right > bounds.x)) continue;
    const block = (box: Rect) => {
      if (sameRow(bounds, box)) spans.push({ left: box.x, right: box.x + box.width });
    };
    for (const obstacle of obstacles) if (obstacle.kind !== 'line') block(obstacle);
    for (const other of annotations) if (other !== range && other.bounds) block(other.bounds);
    for (const dx of nearestSlides(bounds, spans)) {
      if (!fitsInside(bounds, rect, dx) || !fitsInside(bounds, chartArea, dx)) continue;
      moveAnnotationBy(range, label, dx, 0, measure);
      break;
    }
  }
}

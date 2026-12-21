/** Sample resolved annotation positions during data updates. */
import type { Point, ResolvedAnnotation } from '@opendata-ai/openchart-core';
import { refreshConnector } from './geometry';
import { markerClearance } from './resolve-text';

/** Sample label and attachment independently. Leader visibility is chosen by the final layout. */
export function interpolateAnnotationGeometry(
  before: ResolvedAnnotation,
  after: ResolvedAnnotation,
  t: number,
): ResolvedAnnotation {
  if (t >= 1) return structuredClone(after);
  const result = structuredClone(after);
  const point = (a: Point, b: Point): Point => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  if (before.label && result.label) {
    // The same ink can change SVG anchors when a label flips at a plot edge.
    const flip = before.label.style.textAnchor !== result.label.style.textAnchor;
    const start = flip && before.bounds && result.bounds ? before.bounds : before.label;
    const end = flip && before.bounds && result.bounds ? result.bounds : result.label;
    const dx = (start.x - end.x) * (1 - t);
    const dy = (start.y - end.y) * (1 - t);
    result.label.x += dx;
    result.label.y += dy;
    if (result.label.bounds) {
      result.label.bounds.x += dx;
      result.label.bounds.y += dy;
    }
    // Without a subtitle the block and the label can share a single rectangle.
    if (result.bounds && result.bounds !== result.label.bounds) {
      result.bounds.x += dx;
      result.bounds.y += dy;
    }
    if (result.subtitle) {
      result.subtitle.x += dx;
      result.subtitle.y += dy;
    }
  }
  if (before.footnote && result.footnote) result.footnote = point(before.footnote, result.footnote);
  if (before.dot && result.dot) {
    Object.assign(result.dot, point(before.dot, result.dot));
    result.dot.radius = before.dot.radius + (result.dot.radius - before.dot.radius) * t;
  }
  if (before.line && result.line) {
    result.line.start = point(before.line.start, result.line.start);
    result.line.end = point(before.line.end, result.line.end);
  }
  if (before.rect && result.rect) {
    const rect = result.rect;
    Object.assign(rect, point(before.rect, rect));
    rect.width = before.rect.width + (rect.width - before.rect.width) * t;
    rect.height = before.rect.height + (rect.height - before.rect.height) * t;
  }
  const connector = result.label?.connector;
  if (connector?.endpoint && result.bounds) {
    const start = before.label?.connector?.endpoint ?? before.dot ?? connector.endpoint;
    connector.endpoint = point(start, connector.endpoint);
    result.label!.connector = refreshConnector(
      connector,
      result.bounds,
      markerClearance(result.dot),
      true,
    );
  }
  return result;
}

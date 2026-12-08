import type { GeoMapPointShape, Rect } from '@opendata-ai/openchart-core';

/** Width of a spike's base in pixels. */
export const SPIKE_BASE_WIDTH = 7;

/**
 * Path data for a point symbol in absolute coordinates.
 *
 * `size` is the radius of the circle of equal area for `circle`, `square`,
 * `diamond` and `triangle`, which are centered on `(cx, cy)`. For `spike` it is
 * the height: the base midpoint sits at `(cx, cy)` and the tip at
 * `(cx, cy - size)`.
 */
export function pointShapePath(
  _shape: GeoMapPointShape,
  _size: number,
  _cx: number,
  _cy: number,
): string {
  throw new Error('pointShapePath is not implemented');
}

/** The axis-aligned box around a point symbol; `size` as in `pointShapePath`. */
export function pointShapeBounds(
  _shape: GeoMapPointShape,
  _size: number,
  _cx: number,
  _cy: number,
): Rect {
  throw new Error('pointShapeBounds is not implemented');
}

/** Whether `(x, y)` lies inside a point symbol; `size` as in `pointShapePath`. */
export function pointShapeContains(
  _shape: GeoMapPointShape,
  _size: number,
  _cx: number,
  _cy: number,
  _x: number,
  _y: number,
): boolean {
  throw new Error('pointShapeContains is not implemented');
}

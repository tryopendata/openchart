/**
 * Pure path geometry for map flow lines: straight chords, quadratic arcs,
 * projected great circles, arrowheads and the path shortening that keeps a
 * stroke from poking through its arrowhead. Inputs and outputs are pixels in
 * map-local coordinates (great circles take lon/lat plus a projector). Nothing
 * here reads a spec, a theme or the DOM, so the vanilla update tween can rebuild
 * the same paths frame by frame.
 */

/** A point in map-local pixel coordinates (SVG, y down). */
export interface ScreenPoint {
  x: number;
  y: number;
}

/** Arrowhead sizing input: the line's stroke width in px. */
export interface ArrowOptions {
  strokeWidth: number;
}

/** A drawable line: visible path, optional arrowhead and the visible length. */
export interface LinePathGeometry {
  /** Visible path data; great circles split at clip/antimeridian breaks into several subpaths. */
  path: string;
  /** Closed triangle path at the end, when an arrow was requested and fits. */
  arrowPath?: string;
  /** Visible length in px after arrow shortening, summed over subpaths. */
  length: number;
}

/** Bend factor for arcs: the control point sits this fraction of the chord length off the midpoint. */
export const ARC_BEND = 0.25;

/** Paths shorter than this get no arrowhead. */
export const MIN_ARROW_PATH_LENGTH = 8;

/** Endpoints closer than this after projection are a zero-length line. */
export const ZERO_LENGTH_EPSILON = 0.5;

/**
 * A straight chord from `start` to `end`.
 * @throws {Error} Not implemented yet (scaffold stub).
 */
export function straightLineGeometry(
  _start: ScreenPoint,
  _end: ScreenPoint,
  _arrow: ArrowOptions | null,
): LinePathGeometry {
  throw new Error('not implemented');
}

/**
 * The quadratic control point for an arc from `start` to `end`: the chord
 * midpoint plus `(dy, -dx) * ARC_BEND`, which is left of the direction of
 * travel in y-down coordinates, so a west-to-east arc bows up and the reverse
 * line bows the other way.
 * @throws {Error} Not implemented yet (scaffold stub).
 */
export function arcControlPoint(_start: ScreenPoint, _end: ScreenPoint): ScreenPoint {
  throw new Error('not implemented');
}

/**
 * A quadratic arc from `start` to `end` bent by `arcControlPoint`.
 * @throws {Error} Not implemented yet (scaffold stub).
 */
export function arcLineGeometry(
  _start: ScreenPoint,
  _end: ScreenPoint,
  _arrow: ArrowOptions | null,
): LinePathGeometry {
  throw new Error('not implemented');
}

/**
 * A great-circle route between two lon/lat positions, sampled and projected.
 * Returns null when no sampled point projects.
 * @throws {Error} Not implemented yet (scaffold stub).
 */
export function greatCircleLineGeometry(
  _start: [number, number],
  _end: [number, number],
  _project: (lonLat: [number, number]) => ScreenPoint | null,
  _arrow: ArrowOptions | null,
): LinePathGeometry | null {
  throw new Error('not implemented');
}

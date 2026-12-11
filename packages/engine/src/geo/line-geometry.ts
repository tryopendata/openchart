import type { GeoMapLineMark, Rect } from '@opendata-ai/openchart-core';
import { geoDistance, geoInterpolate } from 'd3-geo';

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

const xy = ({ x, y }: ScreenPoint) => `${x} ${y}`;
const distance = (a: ScreenPoint, b: ScreenPoint) => Math.hypot(b.x - a.x, b.y - a.y);

function interpolate(a: ScreenPoint, b: ScreenPoint, t: number): ScreenPoint {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function arrowLength(arrow: ArrowOptions | null, length: number): number {
  if (!arrow || !Number.isFinite(arrow.strokeWidth) || length < MIN_ARROW_PATH_LENGTH) return 0;
  return Math.min(Math.max(6, arrow.strokeWidth * 2.5), 0.4 * length);
}

function arrowhead(
  tip: ScreenPoint,
  base: ScreenPoint,
  tangentStart: ScreenPoint,
  length: number,
): string {
  const halfWidth = length / 2;
  const tangentLength = distance(tangentStart, tip);
  const dx = ((tangentStart.y - tip.y) / tangentLength) * halfWidth;
  const dy = ((tip.x - tangentStart.x) / tangentLength) * halfWidth;
  return `M ${xy(tip)} L ${base.x + dx} ${base.y + dy} L ${base.x - dx} ${base.y - dy} Z`;
}

/** A straight chord from `start` to `end`. */
export function straightLineGeometry(
  start: ScreenPoint,
  end: ScreenPoint,
  arrow: ArrowOptions | null,
): LinePathGeometry {
  const length = distance(start, end);
  const trim = arrowLength(arrow, length);
  if (!trim) return { path: `M ${xy(start)} L ${xy(end)}`, length };
  const base = interpolate(start, end, (length - trim) / length);
  return {
    path: `M ${xy(start)} L ${xy(base)}`,
    arrowPath: arrowhead(end, base, start, trim),
    length: length - trim,
  };
}

/**
 * The quadratic control point for an arc from `start` to `end`: the chord
 * midpoint plus `(dy, -dx) * ARC_BEND`, which is left of the direction of
 * travel in y-down coordinates, so a west-to-east arc bows up and the reverse
 * line bows the other way.
 */
export function arcControlPoint(start: ScreenPoint, end: ScreenPoint): ScreenPoint {
  const mid = interpolate(start, end, 0.5);
  return {
    x: mid.x + (end.y - start.y) * ARC_BEND,
    y: mid.y - (end.x - start.x) * ARC_BEND,
  };
}

// In chord units the derivative has constant forward speed 1 and sideways
// speed 2 * ARC_BEND * (2t - 1). Integrate its magnitude to measure the arc.
function arcLengthFraction(t: number): number {
  const bend = 2 * ARC_BEND;
  const integral = (u: number) => (u * Math.hypot(1, u) + Math.asinh(u)) / 2;
  return (integral(bend * (2 * t - 1)) + integral(bend)) / (2 * bend);
}

/** A quadratic arc from `start` to `end` bent by `arcControlPoint`. */
export function arcLineGeometry(
  start: ScreenPoint,
  end: ScreenPoint,
  arrow: ArrowOptions | null,
): LinePathGeometry {
  const control = arcControlPoint(start, end);
  const chord = distance(start, end);
  const length = chord * arcLengthFraction(1);
  const trim = arrowLength(arrow, length);
  if (!trim) return { path: `M ${xy(start)} Q ${xy(control)} ${xy(end)}`, length };

  let lo = 0;
  let hi = 1;
  for (let index = 0; index < 32; index++) {
    const t = (lo + hi) / 2;
    if (chord * arcLengthFraction(t) < length - trim) lo = t;
    else hi = t;
  }
  const t = (lo + hi) / 2;
  // De Casteljau's first half is the same curve up to t.
  const firstControl = interpolate(start, control, t);
  const base = interpolate(firstControl, interpolate(control, end, t), t);
  return {
    path: `M ${xy(start)} Q ${xy(firstControl)} ${xy(base)}`,
    arrowPath: arrowhead(end, base, control, trim),
    length: chord * arcLengthFraction(t),
  };
}

type LonLat = [number, number];
type Project = (lonLat: LonLat) => ScreenPoint | null;

function finitePoint(point: ScreenPoint | null): point is ScreenPoint {
  return point !== null && Number.isFinite(point.x) && Number.isFinite(point.y);
}

function polylineLength(points: ScreenPoint[]): number {
  let length = 0;
  for (let index = 1; index < points.length; index++) {
    length += distance(points[index - 1], points[index]);
  }
  return length;
}

function crossesProjectionSeam(
  previous: ScreenPoint,
  point: ScreenPoint,
  midpoint: ScreenPoint,
): boolean {
  // A projection can return finite points on both sides of its cut, including
  // when the projection is rotated. A step straddling the cut has a projected
  // midpoint near one end and a jump to the other.
  return distance(interpolate(previous, point, 0.5), midpoint) > distance(previous, point) / 3;
}

function seamEdges(
  projectAt: (t: number) => ScreenPoint | null,
  left: number,
  right: number,
  before: ScreenPoint,
  after: ScreenPoint,
): [ScreenPoint, ScreenPoint] {
  // Retain the visible section on both sides, even when the cut is between
  // the final two samples. Keep separate endpoints across the jump.
  for (let index = 0; index < 24; index++) {
    const t = (left + right) / 2;
    const point = projectAt(t);
    if (!finitePoint(point)) break;
    if (distance(point, before) < distance(point, after)) {
      left = t;
      before = point;
    } else {
      right = t;
      after = point;
    }
  }
  return [before, after];
}

function trimPolyline(points: ScreenPoint[], trim: number): string | undefined {
  const tip = points.at(-1);
  if (!trim || !tip) return undefined;
  let tangentStart: ScreenPoint | undefined;
  let remaining = trim;
  for (let index = points.length - 1; index > 0; index--) {
    const from = points[index - 1];
    const to = points[index];
    const span = distance(from, to);
    if (span === 0) continue;
    tangentStart ??= from;
    if (remaining > span) {
      remaining -= span;
      continue;
    }
    const base = interpolate(to, from, remaining / span);
    points.splice(index, points.length - index, base);
    return arrowhead(tip, base, tangentStart, trim);
  }
  return undefined;
}

/**
 * A great-circle route between two lon/lat positions, sampled and projected.
 * Returns null when there is no drawable subpath or no unique great circle.
 */
export function greatCircleLineGeometry(
  start: LonLat,
  end: LonLat,
  project: Project,
  arrow: ArrowOptions | null,
): LinePathGeometry | null {
  const angle = geoDistance(start, end);
  if (!Number.isFinite(angle) || Math.PI - angle < 1e-12) return null;
  const circle = geoInterpolate(start, end);
  const projectAt = (t: number) => project(circle(t));
  const degrees = (angle * 180) / Math.PI;
  const steps = degrees > 90 ? Math.min(128, Math.ceil(degrees / 2)) : 32;
  const paths: ScreenPoint[][] = [];
  let segment: ScreenPoint[] = [];
  for (let index = 0; index <= steps; index++) {
    const point =
      index === 0 ? project(start) : index === steps ? project(end) : projectAt(index / steps);
    if (!finitePoint(point)) {
      segment = [];
      continue;
    }
    const last = segment.at(-1);
    const midpoint = last ? projectAt((index - 0.5) / steps) : null;
    if (!last || !finitePoint(midpoint)) {
      segment = [];
      paths.push(segment);
    } else if (crossesProjectionSeam(last, point, midpoint)) {
      const [before, after] = seamEdges(projectAt, (index - 1) / steps, index / steps, last, point);
      segment.push(before);
      segment = [after];
      paths.push(segment);
    }
    segment.push(point);
  }
  const length = paths.reduce((sum, points) => sum + polylineLength(points), 0);
  if (!Number.isFinite(length) || length === 0) return null;
  const lastLength = polylineLength(segment);
  const requestedTrim = arrowLength(arrow, length);
  // A seam may leave a short final fragment. Keep its arrow on that side of the cut.
  const trim = requestedTrim < lastLength ? requestedTrim : 0.4 * lastLength;
  const arrowPath = trimPolyline(segment, trim);
  const path = paths
    .filter((points) => points.length > 1)
    .map((points) => `M ${points.map(xy).join(' L ')}`)
    .join(' ');
  return { path, ...(arrowPath ? { arrowPath } : {}), length: arrowPath ? length - trim : length };
}

/** Bounds for the M/L/Q/Z commands emitted here. Control points optionally count as obstacles. */
function linePathBounds(path: string, includeControl = false): Rect {
  let x = Infinity;
  let y = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  const include = (point: ScreenPoint) => {
    x = Math.min(x, point.x);
    y = Math.min(y, point.y);
    right = Math.max(right, point.x);
    bottom = Math.max(bottom, point.y);
  };
  const tokens = path.split(' ');
  let start: ScreenPoint = { x: 0, y: 0 };
  for (let index = 0; index < tokens.length; ) {
    const command = tokens[index++];
    if (command === 'Z') continue;
    const point = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
    if (command !== 'Q') {
      include(point);
      start = point;
      continue;
    }
    const end = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
    include(end);
    if (includeControl) include(point);
    else {
      for (const axis of ['x', 'y'] as const) {
        const t = (start[axis] - point[axis]) / (start[axis] - 2 * point[axis] + end[axis]);
        if (t > 0 && t < 1)
          include(interpolate(interpolate(start, point, t), interpolate(point, end, t), t));
      }
    }
    start = end;
  }
  return { x, y, width: right - x, height: bottom - y };
}

export function lineMarkBounds(mark: GeoMapLineMark, includeControl = false): Rect {
  const path = linePathBounds(mark.path, includeControl);
  const arrow = mark.arrowPath ? linePathBounds(mark.arrowPath) : path;
  const radius = mark.strokeWidth / 2;
  const x = Math.min(path.x - radius, arrow.x, mark.x1, mark.x2);
  const y = Math.min(path.y - radius, arrow.y, mark.y1, mark.y2);
  const right = Math.max(path.x + path.width + radius, arrow.x + arrow.width, mark.x1, mark.x2);
  const bottom = Math.max(path.y + path.height + radius, arrow.y + arrow.height, mark.y1, mark.y2);
  return { x, y, width: right - x, height: bottom - y };
}

interface EdgeInsets {
  left: number;
  top: number;
  right: number;
  bottom: number;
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
    left = Math.min(left, bounds.x);
    top = Math.min(top, bounds.y);
    right = Math.max(right, bounds.x + bounds.width);
    bottom = Math.max(bottom, bounds.y + bounds.height);
    const decoration = mark.arrowPath ? Math.max(6, mark.strokeWidth * 2.5) : mark.strokeWidth / 2;
    lineMargin = Math.max(lineMargin, decoration);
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

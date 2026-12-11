import type { GeoMapLineMark, Rect } from '@opendata-ai/openchart-core';
import { geoDistance, geoInterpolate } from 'd3-geo';

/**
 * Pure path geometry for map flow lines: straight chords, cubic arcs,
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
  /** Untrimmed cubic control polygon, for arc and straight lines. */
  cubic?: [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint];
}

type Cubic = NonNullable<LinePathGeometry['cubic']>;

/** Bend factor for arcs: the control point sits this fraction of the chord length off the midpoint. */
export const ARC_BEND = 0.2;

/** Paths shorter than this get no arrowhead. */
export const MIN_ARROW_PATH_LENGTH = 8;

/** Endpoints closer than this after projection are a zero-length line. */
export const ZERO_LENGTH_EPSILON = 0.5;

const xy = ({ x, y }: ScreenPoint) => `${x} ${y}`;
const distance = (a: ScreenPoint, b: ScreenPoint) => Math.hypot(b.x - a.x, b.y - a.y);

function interpolate(a: ScreenPoint, b: ScreenPoint, t: number): ScreenPoint {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function cubicPath([p0, p1, p2, p3]: Cubic): string {
  return `M ${xy(p0)} C ${xy(p1)} ${xy(p2)} ${xy(p3)}`;
}

export function cubicPoint([p0, p1, p2, p3]: Cubic, t: number): ScreenPoint {
  const s = 1 - t;
  const a = s * s * s;
  const b = 3 * s * s * t;
  const c = 3 * s * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  };
}

/** The first portion of a cubic, split at t by de Casteljau. */
function splitCubic([p0, p1, p2, p3]: Cubic, t: number): Cubic {
  const a = interpolate(p0, p1, t);
  const b = interpolate(p1, p2, t);
  const c = interpolate(p2, p3, t);
  const d = interpolate(a, b, t);
  const e = interpolate(b, c, t);
  return [p0, a, d, interpolate(d, e, t)];
}

const CUBIC_LENGTH_STEPS = 256;

/**
 * A cubic Bezier line, trimmed at the arrow base when an arrow fits.
 * Sample arc length from the tip so the same samples locate the split.
 */
export function cubicLineGeometry(
  p0: ScreenPoint,
  p1: ScreenPoint,
  p2: ScreenPoint,
  p3: ScreenPoint,
  arrow: ArrowOptions | null,
): LinePathGeometry {
  const cubic: Cubic = [p0, p1, p2, p3];
  const tailLengths = [0];
  let previous = p3;
  let length = 0;
  for (let step = 1; step <= CUBIC_LENGTH_STEPS; step++) {
    const point = cubicPoint(cubic, 1 - step / CUBIC_LENGTH_STEPS);
    length += distance(previous, point);
    tailLengths.push(length);
    previous = point;
  }
  let eligibilityLength = length;
  if (arrow && length < MIN_ARROW_PATH_LENGTH) {
    // Chord sums underestimate a curved path's length. Cancel the leading
    // error near the arrow threshold using the half-resolution chord sum.
    let coarseLength = 0;
    previous = p3;
    for (let step = 2; step <= CUBIC_LENGTH_STEPS; step += 2) {
      const point = cubicPoint(cubic, 1 - step / CUBIC_LENGTH_STEPS);
      coarseLength += distance(previous, point);
      previous = point;
    }
    eligibilityLength += (length - coarseLength) / 3;
  }
  let trim = arrowLength(arrow, eligibilityLength);
  if (!trim) return { path: cubicPath(cubic), length, cubic };

  const step = tailLengths.findIndex((tail) => tail >= trim);
  const before = tailLengths[step - 1];
  const fraction = (trim - before) / (tailLengths[step] - before);
  let t = 1 - (step - 1 + fraction) / CUBIC_LENGTH_STEPS;
  // When the endpoint derivative vanishes, the nearest distinct control
  // gives the limiting tangent. A nonzero length guarantees one exists.
  const tangentStart = distance(p2, p3) > 0 ? p2 : distance(p1, p3) > 0 ? p1 : p0;
  const tangentLength = distance(tangentStart, p3);
  const tx = (p3.x - tangentStart.x) / tangentLength;
  const ty = (p3.y - tangentStart.y) / tangentLength;
  const depthOf = (point: ScreenPoint) => (p3.x - point.x) * tx + (p3.y - point.y) * ty;
  let visible = splitCubic(cubic, t);
  let depth = depthOf(visible[3]);
  if (depth <= 0) {
    // A reversal inside the requested trim can put the base ahead of the
    // tip. In that case keep the arrow on the portion that approaches it.
    const requestedT = t;
    for (const candidate of cubicExtrema(depthOf(p0), depthOf(p1), depthOf(p2), 0)) {
      if (candidate <= requestedT || candidate >= 1) continue;
      const split = splitCubic(cubic, candidate);
      const candidateDepth = depthOf(split[3]);
      if (candidateDepth > depth) {
        depth = candidateDepth;
        visible = split;
        t = candidate;
      }
    }
    if (depth <= 0) return { path: cubicPath(cubic), length, cubic };
    const position = (1 - t) * CUBIC_LENGTH_STEPS;
    const i = Math.floor(position);
    trim = tailLengths[i] + (position - i) * (tailLengths[i + 1] - tailLengths[i]);
  }
  const base = { x: p3.x - depth * tx, y: p3.y - depth * ty };
  return {
    path: cubicPath(visible),
    // Center the triangle on the tangent and keep the end of the stroke
    // on its base even when the curve approaches it from the side.
    arrowPath: arrowhead(p3, base, tangentStart, trim, distance(base, visible[3])),
    length: length - trim,
    cubic,
  };
}

/** Arrowhead width as a share of its length: a slim head that still clears the stroke. */
const ARROW_WIDTH_RATIO = 0.85;

/** Arrowhead length for a stroke, before the 40% cap on short paths. */
export function arrowheadSize(strokeWidth: number): number {
  return Math.max(6, 4 + strokeWidth * 1.5);
}

function arrowLength(arrow: ArrowOptions | null, length: number): number {
  if (!arrow || !Number.isFinite(arrow.strokeWidth) || length < MIN_ARROW_PATH_LENGTH) return 0;
  return Math.min(arrowheadSize(arrow.strokeWidth), 0.4 * length);
}

function arrowhead(
  tip: ScreenPoint,
  base: ScreenPoint,
  tangentStart: ScreenPoint,
  length: number,
  minimumHalfWidth = 0,
): string {
  const halfWidth = Math.max((length * ARROW_WIDTH_RATIO) / 2, minimumHalfWidth);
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
  const cubic: Cubic = [start, interpolate(start, end, 1 / 3), interpolate(start, end, 2 / 3), end];
  const length = distance(start, end);
  const trim = arrowLength(arrow, length);
  if (!trim) return { path: `M ${xy(start)} L ${xy(end)}`, length, cubic };
  const base = interpolate(start, end, (length - trim) / length);
  return {
    path: `M ${xy(start)} L ${xy(base)}`,
    arrowPath: arrowhead(end, base, start, trim),
    length: length - trim,
    cubic,
  };
}

function elevateQuadratic(start: ScreenPoint, control: ScreenPoint, end: ScreenPoint): Cubic {
  return [start, interpolate(start, control, 2 / 3), interpolate(end, control, 2 / 3), end];
}

/** The untrimmed cubic polygon of the standard quadratic arc. */
export function arcCubic(start: ScreenPoint, end: ScreenPoint): Cubic {
  return elevateQuadratic(start, arcControlPoint(start, end), end);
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
  const cubic = elevateQuadratic(start, control, end);
  const chord = distance(start, end);
  const length = chord * arcLengthFraction(1);
  const trim = arrowLength(arrow, length);
  if (!trim) return { path: cubicPath(cubic), length, cubic };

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
    path: cubicPath(elevateQuadratic(start, firstControl, base)),
    arrowPath: arrowhead(end, base, control, trim),
    length: chord * arcLengthFraction(t),
    cubic,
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

/** Interior parameters where one component of the cubic derivative vanishes. */
function cubicExtrema(p0: number, p1: number, p2: number, p3: number): number[] {
  const d0 = p1 - p0;
  const d1 = p2 - p1;
  const d2 = p3 - p2;
  const a = d0 - 2 * d1 + d2;
  const b = 2 * (d1 - d0);
  if (a === 0) return b === 0 ? [] : [-d0 / b];
  const discriminant = b * b - 4 * a * d0;
  if (discriminant < 0) return [];
  if (discriminant === 0) return [-b / (2 * a)];
  // Avoid cancellation when the two roots are far apart in magnitude.
  const q = (-b - (b < 0 ? -1 : 1) * Math.sqrt(discriminant)) / 2;
  return [q / a, d0 / q];
}

/** Bounds for SVG line paths. Control points optionally count as obstacles. */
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
    if (command === 'C') {
      const second = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
      const end = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
      include(end);
      if (includeControl) {
        include(point);
        include(second);
      } else {
        const cubic: Cubic = [start, point, second, end];
        for (const axis of ['x', 'y'] as const) {
          for (const t of cubicExtrema(start[axis], point[axis], second[axis], end[axis])) {
            if (t > 0 && t < 1) include(cubicPoint(cubic, t));
          }
        }
      }
      start = end;
      continue;
    }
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

/**
 * Flatten a generated flow path, retaining subpath breaks and isolated points.
 * Use the visible path since an arrow can trim the cubic stored on the mark.
 * Each curved segment records how far the curve can stray from its chord.
 */
export function flattenLinePath(path: string): (ScreenPoint & { chordError?: number })[][] {
  const subpaths: (ScreenPoint & { chordError?: number })[][] = [];
  const tokens = path.trim().split(/\s+/);
  let points: (typeof subpaths)[number] = [];
  let index = 0;
  const readPoint = () => ({ x: Number(tokens[index++]), y: Number(tokens[index++]) });
  const flattenCubic = (cubic: Cubic, depth = 0): void => {
    const [start, first, second, end] = cubic;
    // These control deviations bound the distance from the curve to its chord,
    // including a collinear curve that reverses direction.
    const chordError = Math.max(
      distance(first, interpolate(start, end, 1 / 3)),
      distance(second, interpolate(start, end, 2 / 3)),
    );
    if (depth === 12 || chordError <= 0.25) {
      points.push({ ...end, chordError });
      return;
    }
    flattenCubic(splitCubic(cubic, 0.5), depth + 1);
    const [last, next, control, middle] = splitCubic([end, second, first, start], 0.5);
    flattenCubic([middle, control, next, last], depth + 1);
  };
  while (index < tokens.length) {
    const command = tokens[index++];
    if (command === 'M') {
      const start = readPoint();
      points = finitePoint(start) ? [start] : [];
      if (points.length) subpaths.push(points);
      continue;
    }
    const start = points.at(-1);
    if (!start) break;
    if (command === 'Z') {
      points.push(points[0]);
      continue;
    }
    if (command !== 'L' && command !== 'Q' && command !== 'C') break;
    const first = readPoint();
    if (!finitePoint(first)) break;
    if (command === 'L') {
      points.push(first);
      continue;
    }
    const second = readPoint();
    if (!finitePoint(second)) break;
    if (command === 'Q') {
      flattenCubic(elevateQuadratic(start, first, second));
      continue;
    }
    const end = readPoint();
    if (!finitePoint(end)) break;
    flattenCubic([start, first, second, end]);
  }
  return subpaths;
}

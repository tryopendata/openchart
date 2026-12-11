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

/** Width profile and head of a flow shape. */
export interface FlowShapeOptions {
  /** Width at the destination end of the body, px. */
  width: number;
  /** Width at the origin, px. Default flowStartWidth(width). */
  startWidth?: number;
  /** Flare into an arrowhead at the end. */
  arrow: boolean;
  /**
   * Camera zoom the shape is drawn under. Widths, head size and the short-line
   * threshold are screen px; the centerline and the result are map-local, so
   * the shape keeps a constant on-screen size at any zoom. Default 1.
   */
  scale?: number;
}

export interface FlowShapeGeometry {
  /** Closed filled outline in map-local pixels, rounded to hundredths of a screen pixel. */
  shape: string;
  /** Arrowhead base-left, tip, base-right, when an arrow was drawn. */
  head?: [ScreenPoint, ScreenPoint, ScreenPoint];
}

/** Default origin width for a destination width. */
export function flowStartWidth(width: number): number {
  return Math.max(0.75, width * 0.25);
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

export function cubicPath([p0, p1, p2, p3]: Cubic): string {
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

function cubicLength(cubic: Cubic, stride: number): number {
  let length = 0;
  let previous = cubic[3];
  for (let step = stride; step <= CUBIC_LENGTH_STEPS; step += stride) {
    const point = cubicPoint(cubic, 1 - step / CUBIC_LENGTH_STEPS);
    length += distance(previous, point);
    previous = point;
  }
  return length;
}

// Chord sums underestimate a curved path's length. Cancel the leading error
// near the arrow threshold using the half-resolution chord sum.
function correctedCubicLength(cubic: Cubic, length: number): number {
  return length + (length - cubicLength(cubic, 2)) / 3;
}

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
  const eligibilityLength =
    arrow && length < MIN_ARROW_PATH_LENGTH ? correctedCubicLength(cubic, length) : length;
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

/** Half-width of a filled head, with enough flare to clear its body. */
function flowHeadHalfWidth(width: number, length: number): number {
  return Math.max(width / 2 + 1.5, (length * ARROW_WIDTH_RATIO) / 2);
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
): (LinePathGeometry & { centerline: string }) | null {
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
  const pathOf = () =>
    paths
      .filter((points) => points.length > 1)
      .map((points) => `M ${points.map(xy).join(' L ')}`)
      .join(' ');
  const centerline = pathOf();
  const arrowPath = trimPolyline(segment, trim);
  return {
    centerline,
    path: arrowPath ? pathOf() : centerline,
    ...(arrowPath ? { arrowPath } : {}),
    length: arrowPath ? length - trim : length,
  };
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

function legacyLineMarkBounds(mark: GeoMapLineMark, includeControl: boolean): Rect {
  const path = linePathBounds(mark.path, includeControl);
  const arrow = mark.arrowPath ? linePathBounds(mark.arrowPath) : path;
  const radius = mark.strokeWidth / 2;
  const x = Math.min(path.x - radius, arrow.x, mark.x1, mark.x2);
  const y = Math.min(path.y - radius, arrow.y, mark.y1, mark.y2);
  const right = Math.max(path.x + path.width + radius, arrow.x + arrow.width, mark.x1, mark.x2);
  const bottom = Math.max(path.y + path.height + radius, arrow.y + arrow.height, mark.y1, mark.y2);
  return { x, y, width: right - x, height: bottom - y };
}

/** Bounds of the filled shape, with one pixel for its outline. */
export function lineMarkBounds(mark: GeoMapLineMark, includeControl = false): Rect {
  // Older layouts can still supply only the drawn stroke and separate arrow.
  if (!mark.shape) return legacyLineMarkBounds(mark, includeControl);
  const { x, y, width, height } = linePathBounds(mark.shape);
  return { x: x - 1, y: y - 1, width: width + 2, height: height + 2 };
}

/** Refit for the filled outline and the legacy paint retained until the renderer switches. */
export function lineFitBounds(mark: GeoMapLineMark): Rect {
  const shape = lineMarkBounds(mark);
  const path = linePathBounds(mark.path);
  const arrow = mark.arrowPath ? linePathBounds(mark.arrowPath) : undefined;
  const radius = mark.strokeWidth / 2 + 1;
  const x = Math.min(shape.x, path.x - radius, arrow ? arrow.x - 0.5 : Infinity);
  const y = Math.min(shape.y, path.y - radius, arrow ? arrow.y - 0.5 : Infinity);
  const right = Math.max(
    shape.x + shape.width,
    path.x + path.width + radius,
    arrow ? arrow.x + arrow.width + 0.5 : -Infinity,
  );
  const bottom = Math.max(
    shape.y + shape.height,
    path.y + path.height + radius,
    arrow ? arrow.y + arrow.height + 0.5 : -Infinity,
  );
  return { x, y, width: right - x, height: bottom - y };
}

type LineSegment = [ScreenPoint, ScreenPoint] | Cubic;
interface LineSubpath {
  start: ScreenPoint;
  segments: LineSegment[];
  closed?: boolean;
}

/** Read the absolute SVG commands used by flow centerlines and outlines. */
function readLinePath(path: string): LineSubpath[] {
  const subpaths: LineSubpath[] = [];
  const tokens = path.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[^\s,]/g) ?? [];
  let subpath: LineSubpath | undefined;
  let last: ScreenPoint | undefined;
  let index = 0;
  let command = '';
  const readPoint = (): ScreenPoint | null => {
    const point = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
    return finitePoint(point) ? point : null;
  };
  while (index < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[index])) command = tokens[index++];
    if (command === 'M') {
      const start = readPoint();
      if (!start) return [];
      subpath = { start, segments: [] };
      subpaths.push(subpath);
      last = start;
      command = 'L';
      continue;
    }
    if (!subpath || !last || subpath.closed) return [];
    if (command === 'Z') {
      subpath.segments.push([last, subpath.start]);
      subpath.closed = true;
      last = subpath.start;
      command = '';
      continue;
    }
    if (command !== 'L' && command !== 'Q' && command !== 'C') return [];
    const first = readPoint();
    if (!first) return [];
    if (command === 'L') {
      subpath.segments.push([last, first]);
      last = first;
      continue;
    }
    const second = readPoint();
    if (!second) return [];
    if (command === 'Q') {
      subpath.segments.push(elevateQuadratic(last, first, second));
      last = second;
      continue;
    }
    const end = readPoint();
    if (!end) return [];
    subpath.segments.push([last, first, second, end]);
    last = end;
  }
  return subpaths;
}

type FlattenedPoint = ScreenPoint & { chordError?: number };

function flattenSubpath({ start, segments }: LineSubpath, tolerance: number): FlattenedPoint[] {
  const points: FlattenedPoint[] = [start];
  const flattenCubic = (cubic: Cubic, depth = 0): void => {
    const [start, first, second, end] = cubic;
    // These control deviations bound the distance from the curve to its chord,
    // including a collinear curve that reverses direction.
    const chordError = Math.max(
      distance(first, interpolate(start, end, 1 / 3)),
      distance(second, interpolate(start, end, 2 / 3)),
    );
    if (depth === 12 || chordError <= tolerance) {
      points.push({ ...end, chordError });
      return;
    }
    flattenCubic(splitCubic(cubic, 0.5), depth + 1);
    const [last, next, control, middle] = splitCubic([end, second, first, start], 0.5);
    flattenCubic([middle, control, next, last], depth + 1);
  };
  for (const segment of segments) {
    if (segment.length === 2) points.push(segment[1]);
    else flattenCubic(segment);
  }
  return points;
}

/** Flatten a generated flow path for collision checks, retaining breaks and chord errors. */
export function flattenLinePath(path: unknown): FlattenedPoint[][] {
  return typeof path === 'string'
    ? readLinePath(path).map((subpath) => flattenSubpath(subpath, 0.25))
    : [];
}

/** Keep disconnected outlines separate. An empty shape is explicitly unpainted. */
export function flattenFlowOutline(shape: unknown): ScreenPoint[][] | undefined {
  if (shape === '') return [];
  if (typeof shape !== 'string') return undefined;
  const paths = readLinePath(shape);
  if (!paths.length || paths.some((path) => !path.closed)) return undefined;
  const rings = paths.map((path) => flattenSubpath(path, 0.25).slice(0, -1));
  return rings.every((ring) => ring.length >= 3 && ring.every(finitePoint)) ? rings : undefined;
}

/** The endpoint and limiting arrival tangent of the last drawable subpath. */
export function flowPathEnd(
  path: unknown,
): { tip: ScreenPoint; direction: ScreenPoint } | undefined {
  if (typeof path !== 'string') return undefined;
  const last = readLinePath(path).at(-1);
  if (!last) return undefined;
  const normal = endNormal(last, true);
  return {
    tip: last.segments.at(-1)?.at(-1) ?? last.start,
    direction: normal ? { x: -normal.y, y: normal.x } : { x: 0, y: 0 },
  };
}

const samePoint = (a: ScreenPoint, b: ScreenPoint) => a.x === b.x && a.y === b.y;

function unitNormal(from: ScreenPoint, to: ScreenPoint): ScreenPoint {
  const length = distance(from, to);
  return { x: (to.y - from.y) / length, y: (from.x - to.x) / length };
}

function endNormal(path: LineSubpath, reversed: boolean): ScreenPoint | undefined {
  const segments = reversed ? path.segments.slice().reverse() : path.segments;
  for (const segment of segments) {
    const controls = reversed ? segment.slice().reverse() : segment;
    const from = controls[0];
    const to = controls.find((point) => !samePoint(from, point));
    if (to) return reversed ? unitNormal(to, from) : unitNormal(from, to);
  }
}

function roundedPoint({ x, y }: ScreenPoint): ScreenPoint {
  return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
}

function offsetPoint(point: ScreenPoint, normal: ScreenPoint, amount: number): ScreenPoint {
  return roundedPoint({ x: point.x + normal.x * amount, y: point.y + normal.y * amount });
}

function side(a: ScreenPoint, b: ScreenPoint, c: ScreenPoint): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsIntersect(
  a: ScreenPoint,
  b: ScreenPoint,
  c: ScreenPoint,
  d: ScreenPoint,
): boolean {
  if (
    Math.max(a.x, b.x) < Math.min(c.x, d.x) ||
    Math.max(c.x, d.x) < Math.min(a.x, b.x) ||
    Math.max(a.y, b.y) < Math.min(c.y, d.y) ||
    Math.max(c.y, d.y) < Math.min(a.y, b.y)
  )
    return false;
  const ac = Math.sign(side(a, b, c));
  const ad = Math.sign(side(a, b, d));
  const ca = Math.sign(side(c, d, a));
  const cb = Math.sign(side(c, d, b));
  return ac * ad <= 0 && ca * cb <= 0;
}

/** Scan overlapping edge intervals along the outline's longest axis. */
export function firstOutlineCrossing(outline: ScreenPoint[]): [number, number] | undefined {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { x, y } of outline) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const axis = maxX - minX >= maxY - minY ? 'x' : 'y';
  const edges = outline.map((a, index) => {
    const b = outline[(index + 1) % outline.length];
    return { a, b, index, min: Math.min(a[axis], b[axis]), max: Math.max(a[axis], b[axis]) };
  });
  edges.sort((a, b) => a.min - b.min);
  let first: [number, number] | undefined;
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    for (let j = i + 1; j < edges.length && edges[j].min <= edge.max; j++) {
      const other = edges[j];
      const low = Math.min(edge.index, other.index);
      const high = Math.max(edge.index, other.index);
      if (high === low + 1 || (low === 0 && high === edges.length - 1)) continue;
      // Keep the original outline order when more than one loop needs removal.
      if (first && (low > first[0] || (low === first[0] && high >= first[1]))) continue;
      if (segmentsIntersect(edge.a, edge.b, other.a, other.b)) first = [low, high];
    }
  }
  return first;
}

/** Remove loops from folded offsets, including intersections introduced by rounding. */
function simpleOutline(points: ScreenPoint[], head: readonly ScreenPoint[] = []): ScreenPoint[] {
  let outline = points.filter((point, i) => !samePoint(point, points[(i + 1) % points.length]));
  while (outline.length >= 3) {
    const crossing = firstOutlineCrossing(outline);
    if (!crossing) break;
    const [i, j] = crossing;
    const inner = outline.slice(i + 1, j + 1);
    const outer = [...outline.slice(0, i + 1), ...outline.slice(j + 1)];
    const innerKeepsHead = head.every((point) => inner.includes(point));
    const outerKeepsHead = head.every((point) => outer.includes(point));
    if (innerKeepsHead && outerKeepsHead) {
      outline = inner.length > outer.length ? inner : outer;
    } else if (innerKeepsHead || outerKeepsHead) {
      outline = innerKeepsHead ? inner : outer;
    } else {
      // The crossing splits the head across the runs. Drop the body vertices
      // of the crossing edges and keep the three head vertices together.
      const crossingVertices = [
        outline[i],
        outline[i + 1],
        outline[j],
        outline[(j + 1) % outline.length],
      ];
      outline = outline.filter(
        (point) => head.includes(point) || !crossingVertices.includes(point),
      );
    }
  }
  return outline;
}

/**
 * Build a flow shape around an absolute M/L/C/Q centerline without the DOM.
 * Invalid paths or widths and degenerate centerlines yield an empty shape.
 */
export function flowShapeFromPath(
  centerline: string,
  options: FlowShapeOptions,
): FlowShapeGeometry {
  const scale = options?.scale ?? 1;
  if (scale !== 1) {
    if (!Number.isFinite(scale) || scale <= 0) return { shape: '' };
    const screenPath = mapPathNumbers(centerline, (value) => Math.round(value * scale * 100) / 100);
    const screen = flowShapeFromPath(screenPath, { ...options, scale: 1 });
    // The vertices already have hundredth-pixel precision in screen space.
    const back = (value: number) => value / scale;
    const backPoint = ({ x, y }: ScreenPoint): ScreenPoint => ({ x: back(x), y: back(y) });
    return {
      shape: mapPathNumbers(screen.shape, back),
      ...(screen.head && {
        head: [backPoint(screen.head[0]), backPoint(screen.head[1]), backPoint(screen.head[2])],
      }),
    };
  }
  const width = options?.width;
  if (typeof centerline !== 'string' || !Number.isFinite(width) || width <= 0) return { shape: '' };
  const startWidth = options.startWidth ?? flowStartWidth(width);
  if (!Number.isFinite(startWidth) || startWidth < 0) return { shape: '' };
  const paths = readLinePath(centerline).flatMap((path) => {
    const points = flattenSubpath(path, 0.02).filter(
      (point, index, all) => index === 0 || !samePoint(point, all[index - 1]),
    );
    const lengths = [0];
    for (let i = 1; i < points.length; i++) {
      lengths.push(lengths[i - 1] + distance(points[i - 1], points[i]));
    }
    const length = lengths[lengths.length - 1];
    return Number.isFinite(length) && length > 0 ? [{ path, points, lengths, length }] : [];
  });
  const last = paths.at(-1);
  const totalLength = paths.reduce((sum, { length }) => sum + length, 0);
  if (!last || !Number.isFinite(totalLength)) return { shape: '' };
  let eligibilityLength = totalLength;
  if (options.arrow === true && totalLength < MIN_ARROW_PATH_LENGTH) {
    eligibilityLength = 0;
    for (const { path } of paths) {
      for (const segment of path.segments) {
        eligibilityLength +=
          segment.length === 2
            ? distance(...segment)
            : correctedCubicLength(segment, cubicLength(segment, 1));
      }
    }
  }
  const requestedTrim = arrowLength(
    options.arrow === true ? { strokeWidth: width } : null,
    eligibilityLength,
  );
  // Leave body on the destination side of a seam, even when its fragment is very short.
  const trim = Math.min(requestedTrim, 0.4 * last.length);
  const bodyLength = totalLength - trim;
  const outlines: string[] = [];
  let head: FlowShapeGeometry['head'];
  let traveled = 0;
  for (const part of paths) {
    const { path, points, lengths, length } = part;
    const body = length - (part === last ? trim : 0);
    const steps = Math.max(15, Math.min(159, Math.ceil(body / 3)));
    const left: ScreenPoint[] = [];
    const right: ScreenPoint[] = [];
    let corner: FlowShapeGeometry['head'];
    let j = 1;
    for (let i = 0; i <= steps; i++) {
      const along = i === steps ? body : (body * i) / steps;
      while (j < points.length - 1 && lengths[j] <= along) j++;
      const from = points[j - 1];
      const to = points[j];
      const point = interpolate(from, to, (along - lengths[j - 1]) / (lengths[j] - lengths[j - 1]));
      const end = i === steps && part === last && trim > 0;
      // Use the limiting tangent at each original cap so adjacent trunk slices abut.
      const capNormal =
        i === 0 ? endNormal(path, false) : along === length ? endNormal(path, true) : undefined;
      const normal = capNormal ?? unitNormal(from, to);
      const progress = Math.min(1, (traveled + along) / bodyLength);
      const halfWidth = (startWidth + (width - startWidth) * progress) / 2;
      left.push(offsetPoint(point, normal, halfWidth));
      right.push(offsetPoint(point, normal, -halfWidth));
      if (end) {
        const flare = flowHeadHalfWidth(width, trim);
        corner = [
          offsetPoint(point, normal, flare),
          roundedPoint(points[points.length - 1]),
          offsetPoint(point, normal, -flare),
        ];
      }
    }
    traveled += length;
    const vertices = [...left, ...(corner ?? []), ...right.reverse()];
    if (!vertices.every(finitePoint)) continue;
    const outline = simpleOutline(vertices, corner);
    if (outline.length < 3) continue;
    if (corner?.every((point) => outline.includes(point))) head = corner;
    outlines.push(`M ${outline.map(xy).join(' L ')} Z`);
  }
  return { shape: outlines.join(' '), ...(head ? { head } : {}) };
}

/** Convert the coordinates of an absolute SVG path between map and screen pixels. */
function mapPathNumbers(path: string, convert: (value: number) => number): string {
  if (typeof path !== 'string') return path;
  return path.replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, (token) => {
    const value = convert(Number(token));
    return String(Object.is(value, -0) ? 0 : value);
  });
}

import type { GeoMapLineMark, Rect } from '@opendata-ai/openchart-core';
import { geoDistance, geoInterpolate } from 'd3-geo';

/**
 * Centerlines and filled outlines for map flow lines: straight chords,
 * cubic arcs and projected great circles. Inputs and outputs are pixels in
 * map-local coordinates (great circles take lon/lat plus a projector). Nothing
 * here reads a spec, a theme or the DOM, so the vanilla update tween can rebuild
 * the same paths frame by frame.
 */

/** A point in map-local pixel coordinates (SVG, y down). */
export interface ScreenPoint {
  x: number;
  y: number;
}

/** Projected centerline geometry, before adding the flow's width and head. */
export interface LinePathGeometry {
  /** Centerline path, with a subpath for each visible section of a great circle. */
  centerline: string;
  /** Centerline length in px, summed over drawable subpaths. */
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

/** A cubic Bézier centerline with its sampled length. */
export function cubicLineGeometry(
  p0: ScreenPoint,
  p1: ScreenPoint,
  p2: ScreenPoint,
  p3: ScreenPoint,
): LinePathGeometry {
  const cubic: Cubic = [p0, p1, p2, p3];
  return { centerline: cubicPath(cubic), length: cubicLength(cubic, 1), cubic };
}

/** Arrowhead width as a share of its length: a slim head that still clears the stroke. */
const ARROW_WIDTH_RATIO = 0.85;

/** Arrowhead length for a stroke, before the 40% cap on short paths. */
function arrowheadSize(strokeWidth: number): number {
  return Math.max(6, 4 + strokeWidth * 1.5);
}

/** Half-width of a filled head, with enough flare to clear its body. */
function flowHeadHalfWidth(width: number, length: number): number {
  return Math.max(width / 2 + 1.5, (length * ARROW_WIDTH_RATIO) / 2);
}

/** A straight chord from `start` to `end`, expressed as a cubic for motion. */
export function straightLineGeometry(start: ScreenPoint, end: ScreenPoint): LinePathGeometry {
  const cubic: Cubic = [start, interpolate(start, end, 1 / 3), interpolate(start, end, 2 / 3), end];
  return { centerline: cubicPath(cubic), length: distance(start, end), cubic };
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

// Integrate the derivative magnitude in chord units for the standard arc.
const ARC_LENGTH_RATIO =
  (Math.hypot(1, 2 * ARC_BEND) + Math.asinh(2 * ARC_BEND) / (2 * ARC_BEND)) / 2;

/** A quadratic arc from `start` to `end` bent by `arcControlPoint`. */
export function arcLineGeometry(start: ScreenPoint, end: ScreenPoint): LinePathGeometry {
  const cubic = arcCubic(start, end);
  return { centerline: cubicPath(cubic), length: distance(start, end) * ARC_LENGTH_RATIO, cubic };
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

/**
 * A great-circle route between two lon/lat positions, sampled and projected.
 * Returns null when there is no drawable subpath or no unique great circle.
 */
export function greatCircleLineGeometry(
  start: LonLat,
  end: LonLat,
  project: Project,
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
  const centerline = paths
    .filter((points) => points.length > 1)
    .map((points) => `M ${points.map(xy).join(' L ')}`)
    .join(' ');
  return { centerline, length };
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

/** Fit the painted outline and casing, or the centerline of a zero-width flow. */
export function lineMarkBounds({
  shape,
  centerline,
}: Pick<GeoMapLineMark, 'shape' | 'centerline'>): Rect {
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
  for (const { start, segments } of readLinePath(shape || centerline)) {
    include(start);
    for (const segment of segments) {
      if (segment.length === 2) include(segment[1]);
      else {
        include(segment[3]);
        for (const axis of ['x', 'y'] as const) {
          const [a, b, c, d] = segment;
          for (const t of cubicExtrema(a[axis], b[axis], c[axis], d[axis])) {
            if (t > 0 && t < 1) include(cubicPoint(segment, t));
          }
        }
      }
    }
  }
  if (x === Infinity) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: x - 1, y: y - 1, width: right - x + 2, height: bottom - y + 2 };
}

type LineSegment = [ScreenPoint, ScreenPoint] | Cubic;
interface LineSubpath {
  start: ScreenPoint;
  segments: LineSegment[];
  closed?: boolean;
}

/** Read the absolute SVG commands used by flow centerlines and outlines. */
function readLinePath(path: string, scale = 1): LineSubpath[] {
  const subpaths: LineSubpath[] = [];
  const tokens = path.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[^\s,]/g) ?? [];
  let subpath: LineSubpath | undefined;
  let last: ScreenPoint | undefined;
  let index = 0;
  let command = '';
  const readPoint = (): ScreenPoint | null => {
    let x = Number(tokens[index++]);
    let y = Number(tokens[index++]);
    if (scale !== 1) {
      // Keep the same screen-space precision when subdividing the centerline.
      x = Math.round(x * scale * 100) / 100 / scale;
      y = Math.round(y * scale * 100) / 100 / scale;
    }
    const point = { x, y };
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

function flattenSubpath({ start, segments }: LineSubpath, tolerance: number): ScreenPoint[] {
  const points = [start];
  const toleranceSquared = tolerance * tolerance;
  const flattenCubic = (cubic: Cubic, depth = 0): void => {
    const [start, first, second, end] = cubic;
    // These control deviations bound the distance from the curve to its chord,
    // including a collinear curve that reverses direction.
    const dx = (end.x - start.x) / 3;
    const dy = (end.y - start.y) / 3;
    if (
      depth === 12 ||
      ((first.x - (start.x + dx)) ** 2 + (first.y - (start.y + dy)) ** 2 <= toleranceSquared &&
        (second.x - (start.x + 2 * dx)) ** 2 + (second.y - (start.y + 2 * dy)) ** 2 <=
          toleranceSquared)
    ) {
      points.push(end);
      return;
    }
    const a = interpolate(start, first, 0.5);
    const b = interpolate(first, second, 0.5);
    const c = interpolate(second, end, 0.5);
    const d = interpolate(a, b, 0.5);
    const e = interpolate(b, c, 0.5);
    const middle = interpolate(d, e, 0.5);
    flattenCubic([start, a, d, middle], depth + 1);
    flattenCubic([middle, e, c, end], depth + 1);
  };
  for (const segment of segments) {
    if (segment.length === 2) points.push(segment[1]);
    else flattenCubic(segment);
  }
  return points;
}

/** Flatten a generated flow path for collision checks, retaining breaks. */
export function flattenLinePath(path: unknown): ScreenPoint[][] {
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

function roundScreenCoordinate(value: number): number {
  const hundredths = value * 100;
  const rounded = Math.round(hundredths);
  // At an exact half in the scaled number, use the original double to round.
  return Math.abs(hundredths - rounded) === 0.5 || !Number.isSafeInteger(rounded)
    ? Number(value.toFixed(2))
    : rounded / 100;
}

function roundedPoint({ x, y }: ScreenPoint): ScreenPoint {
  return { x: roundScreenCoordinate(x), y: roundScreenCoordinate(y) };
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
  const width = options?.width;
  if (
    typeof centerline !== 'string' ||
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(scale) ||
    scale <= 0
  )
    return { shape: '' };
  const startWidth = options.startWidth ?? flowStartWidth(width);
  if (!Number.isFinite(startWidth) || startWidth < 0) return { shape: '' };
  const paths = readLinePath(centerline, scale).flatMap((path) => {
    const points: ScreenPoint[] = [];
    const lengths: number[] = [];
    let length = 0;
    for (const point of flattenSubpath(path, 0.02 / scale)) {
      const screen = scale === 1 ? point : { x: point.x * scale, y: point.y * scale };
      const previous = points[points.length - 1];
      if (previous) {
        if (samePoint(previous, screen)) continue;
        length += distance(previous, screen);
      }
      points.push(screen);
      lengths.push(length);
    }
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
          scale *
          (segment.length === 2
            ? distance(...segment)
            : correctedCubicLength(segment, cubicLength(segment, 1)));
      }
    }
  }
  const requestedTrim =
    options.arrow === true && eligibilityLength >= MIN_ARROW_PATH_LENGTH
      ? Math.min(arrowheadSize(width), 0.4 * eligibilityLength)
      : 0;
  // Leave body on the destination side of a seam, even when its fragment is very short.
  const trim = Math.min(requestedTrim, 0.4 * last.length);
  const bodyLength = totalLength - trim;
  const mapPoint = ({ x, y }: ScreenPoint): ScreenPoint => ({ x: x / scale, y: y / scale });
  const mapXY = ({ x, y }: ScreenPoint) => `${x / scale} ${y / scale}`;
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
    let segmentNormal = unitNormal(points[0], points[1]);
    for (let i = 0; i <= steps; i++) {
      const along = i === steps ? body : (body * i) / steps;
      const previousSegment = j;
      while (j < points.length - 1 && lengths[j] <= along) j++;
      const from = points[j - 1];
      const to = points[j];
      if (j !== previousSegment) segmentNormal = unitNormal(from, to);
      const point = interpolate(from, to, (along - lengths[j - 1]) / (lengths[j] - lengths[j - 1]));
      const end = i === steps && part === last && trim > 0;
      // Use the limiting tangent at each original cap so adjacent trunk slices abut.
      const capNormal =
        i === 0 ? endNormal(path, false) : along === length ? endNormal(path, true) : undefined;
      const normal = capNormal ?? segmentNormal;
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
    if (corner?.every((point) => outline.includes(point))) {
      head = scale === 1 ? corner : [mapPoint(corner[0]), mapPoint(corner[1]), mapPoint(corner[2])];
    }
    outlines.push(`M ${outline.map(scale === 1 ? xy : mapXY).join(' L ')} Z`);
  }
  return { shape: outlines.join(' '), ...(head ? { head } : {}) };
}

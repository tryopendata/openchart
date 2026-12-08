import type {
  DataRow,
  EncodingChannel,
  GeoMapPointMark,
  GeoMapPointShape,
  Rect,
} from '@opendata-ai/openchart-core';

/** Width of a spike's base in pixels. */
export const SPIKE_BASE_WIDTH = 7;

/** Shapes assigned in order when a categorical channel omits its range. */
export const DEFAULT_POINT_SHAPES = ['circle', 'square', 'diamond', 'triangle'] as const;

/** Names accepted by the map point shape encoding. */
export const POINT_SHAPES: readonly GeoMapPointShape[] = [...DEFAULT_POINT_SHAPES, 'spike'];

/** Whether a spec value names a supported point shape. */
export function isPointShape(value: unknown): value is GeoMapPointShape {
  return POINT_SHAPES.some((shape) => shape === value);
}

/** Read a scalar category for the point shape encoding. */
export function shapeCategory(value: unknown): string | undefined {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : undefined;
}

/** List authored categories first, followed by categories in source row order. */
export function pointShapeDomain(channel: EncodingChannel, rows: readonly DataRow[]): string[] {
  const categories = new Set<string>();
  const add = (raw: unknown) => {
    const category = shapeCategory(raw);
    if (category !== undefined) categories.add(category);
  };
  if (Array.isArray(channel.scale?.domain)) channel.scale.domain.forEach(add);
  for (const row of rows) add(row[channel.field]);
  return [...categories];
}

const SQUARE_HALF_WIDTH = Math.sqrt(Math.PI) / 2;
const DIAMOND_HALF_WIDTH = Math.sqrt(Math.PI / 2);
const TRIANGLE_HEIGHT = Math.sqrt(Math.PI * Math.sqrt(3));
const TRIANGLE_HALF_WIDTH = TRIANGLE_HEIGHT / Math.sqrt(3);

/**
 * Path data for a point symbol in absolute coordinates.
 *
 * `size` is the radius of the circle of equal area for `circle`, `square`,
 * `diamond` and `triangle`, which are centered on `(cx, cy)`. For `spike` it is
 * the height: the base midpoint sits at `(cx, cy)` and the tip at
 * `(cx, cy - size)`.
 */
export function pointShapePath(
  shape: GeoMapPointShape,
  size: number,
  cx: number,
  cy: number,
): string {
  const { x, y, width, height } = pointShapeBounds(shape, size, cx, cy);
  const right = x + width;
  const bottom = y + height;
  switch (shape) {
    case 'square':
      return `M${x} ${y}H${right}V${bottom}H${x}Z`;
    case 'diamond':
      return `M${cx} ${y}L${right} ${cy}L${cx} ${bottom}L${x} ${cy}Z`;
    case 'triangle':
    case 'spike':
      return `M${cx} ${y}L${right} ${bottom}H${x}Z`;
    default:
      return `M${x} ${cy}A${size} ${size} 0 0 1 ${right} ${cy}A${size} ${size} 0 0 1 ${x} ${cy}Z`;
  }
}

/** The axis-aligned box around a point symbol, with size as in pointShapePath. */
export function pointShapeBounds(
  shape: GeoMapPointShape,
  size: number,
  cx: number,
  cy: number,
): Rect {
  switch (shape) {
    case 'square': {
      const half = size * SQUARE_HALF_WIDTH;
      return { x: cx - half, y: cy - half, width: half * 2, height: half * 2 };
    }
    case 'diamond': {
      const half = size * DIAMOND_HALF_WIDTH;
      return { x: cx - half, y: cy - half, width: half * 2, height: half * 2 };
    }
    case 'triangle': {
      const height = size * TRIANGLE_HEIGHT;
      const half = size * TRIANGLE_HALF_WIDTH;
      return { x: cx - half, y: cy - (2 * height) / 3, width: half * 2, height };
    }
    case 'spike':
      return { x: cx - SPIKE_BASE_WIDTH / 2, y: cy - size, width: SPIKE_BASE_WIDTH, height: size };
    default:
      return { x: cx - size, y: cy - size, width: size * 2, height: size * 2 };
  }
}

/** Whether (x, y) lies inside a point symbol, with size as in pointShapePath. */
export function pointShapeContains(
  shape: GeoMapPointShape,
  size: number,
  cx: number,
  cy: number,
  x: number,
  y: number,
): boolean {
  const dx = Math.abs(x - cx);
  const dy = Math.abs(y - cy);
  switch (shape) {
    case 'square':
      return Math.max(dx, dy) <= size * SQUARE_HALF_WIDTH;
    case 'diamond':
      return dx + dy <= size * DIAMOND_HALF_WIDTH;
    case 'triangle':
    case 'spike': {
      const bounds = pointShapeBounds(shape, size, cx, cy);
      const fromTip = y - bounds.y;
      const halfWidth = bounds.width / 2;
      if (fromTip < 0 || y > bounds.y + bounds.height) return false;
      return dx <= (bounds.height === 0 ? halfWidth : (halfWidth * fromTip) / bounds.height);
    }
    default:
      return Math.hypot(dx, dy) <= size;
  }
}

/** The geometric size passed to the point shape helpers. */
export function pointMarkSize(mark: GeoMapPointMark): number {
  return mark.height ?? mark.r;
}

/** Bounds of a positioned map point in map-local coordinates. */
export function pointMarkBounds(mark: GeoMapPointMark): Rect {
  return pointShapeBounds(mark.shape, pointMarkSize(mark), mark.cx, mark.cy);
}

/** Position a point in its own view and rebuild its absolute path. */
export function positionPointMark(mark: GeoMapPointMark, cx: number, cy: number): GeoMapPointMark {
  return {
    ...mark,
    cx,
    cy,
    ...(mark.shape === 'circle'
      ? {}
      : { path: pointShapePath(mark.shape, pointMarkSize(mark), cx, cy) }),
  };
}

/** Order point marks by descending area so smaller symbols remain visible. */
export function comparePointMarkAreas(a: GeoMapPointMark, b: GeoMapPointMark): number {
  if (a.height === undefined && b.height === undefined) return b.r - a.r;
  const area = (mark: GeoMapPointMark) =>
    mark.height === undefined ? Math.PI * mark.r ** 2 : (SPIKE_BASE_WIDTH * mark.height) / 2;
  return area(b) - area(a);
}

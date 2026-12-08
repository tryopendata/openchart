import type {
  GeoDetailLayer,
  GeoDetailLayerLayout,
  GeoInset,
  GeoMapGeo,
  GeoMapPointMark,
  GeoProjectionContext,
  Rect,
} from '@opendata-ai/openchart-core';
import type { GeoIdentityTransform, GeoProjection } from 'd3-geo';
import { geoPath } from 'd3-geo';
import type { FeatureCollection, Geometry } from 'geojson';
import { feature as topoFeature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import { type MapTopologyOptions, toMapTopology } from './feature-source';
import type { planGeoMapFrame } from './layout';
import { createPointProjector, type PointViewTemplate } from './point-anchors';
import { projectionName, resolveDefaultProjection } from './projections';

/** A geographic view failure that carries a code for compile diagnostics. */
export class GeoViewGeometryError extends Error {
  constructor(
    public code: string,
    message: string,
    public context?: Record<string, unknown>,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'GeoViewGeometryError';
  }
}
function fail(code: string, message: string, context?: Record<string, unknown>): never {
  throw new GeoViewGeometryError(code, message, context);
}
function objectType(value: unknown): unknown {
  return value && typeof value === 'object' && 'type' in value ? value.type : undefined;
}

/** The decoded features and named topology object for a view. */
export interface DecodedGeoViewSource {
  collection: FeatureCollection;
  objectKey: string;
  topology: Topology;
  object: Topology['objects'][string];
}

/**
 * Decode a named object in a resolved topology.
 * @throws GeoViewGeometryError when the named object is missing.
 */
export function decodeTopologyViewSource(
  topology: Topology,
  objectKey = Object.keys(topology.objects)[0],
): DecodedGeoViewSource {
  if (!Object.hasOwn(topology.objects, objectKey))
    fail('GEO_VIEW_OBJECT', `Geographic object "${objectKey}" is missing from the topology.`, {
      objectKey,
    });
  const object = topology.objects[objectKey];
  const decoded = topoFeature(topology, object);
  const collection: FeatureCollection =
    decoded.type === 'FeatureCollection'
      ? decoded
      : { type: 'FeatureCollection', features: [decoded] };
  return { collection, objectKey, topology, object };
}

/**
 * Decode a geographic view source, with optional winding repair.
 * @throws GeoViewGeometryError when the source or selected object is invalid.
 */
export function decodeGeoViewSource(
  input: unknown,
  objectKey?: string,
  options: MapTopologyOptions = { rewind: false },
): DecodedGeoViewSource {
  if (objectKey !== undefined && objectType(input) !== 'Topology')
    fail('GEO_VIEW_OBJECT', 'objectKey applies only to TopoJSON objects.', { objectKey });

  let topology: Topology;
  try {
    topology = toMapTopology(input, options);
  } catch (cause) {
    throw new GeoViewGeometryError(
      'GEO_VIEW_SOURCE',
      'A geographic view needs a valid TopoJSON or GeoJSON boundary source.',
      { objectKey },
      { cause },
    );
  }
  return decodeTopologyViewSource(topology, objectKey);
}

/**
 * Decode the primary and fit objects for the map's projection context.
 * @throws GeoViewGeometryError when a source or source-plane assertion is invalid.
 */
export function resolveGeoViewSources(
  geo: GeoMapGeo,
  primary = decodeGeoViewSource(geo.features, geo.objectKey, geo),
): {
  primary: DecodedGeoViewSource;
  fit: DecodedGeoViewSource;
  context: GeoProjectionContext;
} {
  if (geo.fitObjectKey !== undefined && objectType(geo.features) !== 'Topology')
    fail('GEO_VIEW_OBJECT', 'fitObjectKey applies only to TopoJSON objects.', {
      objectKey: geo.fitObjectKey,
    });
  const fit =
    geo.fitObjectKey === undefined
      ? primary
      : decodeTopologyViewSource(primary.topology, geo.fitObjectKey);
  const projection = projectionName(geo.projection ?? resolveDefaultProjection(geo.features));
  if (projection !== 'identity' && geo.sourcePlane !== undefined)
    fail('GEO_SOURCE_PLANE', 'sourcePlane applies only to identity source-space views.');
  return {
    primary,
    fit,
    context: {
      projection,
      space: projection === 'identity' ? 'source' : 'geographic',
      ...(geo.sourcePlane ? { sourcePlane: geo.sourcePlane } : {}),
      ...(primary.objectKey ? { objectKey: primary.objectKey } : {}),
      ...(fit.objectKey ? { fitObjectKey: fit.objectKey } : {}),
    },
  };
}
function geographicCoordinates(geometry: Geometry | null): boolean {
  if (!geometry) return true;
  if (geometry.type === 'GeometryCollection')
    return geometry.geometries.every(geographicCoordinates);
  const walk = (value: unknown): boolean => {
    if (!Array.isArray(value)) return false;
    if (typeof value[0] === 'number')
      return (
        value.length >= 2 &&
        Number.isFinite(value[0]) &&
        Number.isFinite(value[1]) &&
        Math.abs(value[0]) <= 180.5 &&
        Math.abs(value[1]) <= 90.5
      );
    return value.every(walk);
  };
  return walk(geometry.coordinates);
}
function uniqueId(id: string, used: Set<string>): void {
  if (typeof id !== 'string' || !id.trim() || id === 'root' || used.has(id))
    fail('GEO_VIEW_ID', `View/layer id "${id}" must be nonempty, unique and cannot be root.`, {
      id,
    });
  used.add(id);
}
/**
 * Project detail layers using the fitted primary projection.
 * @throws GeoViewGeometryError when a detail source, its source plane, id, or zoom bounds are invalid.
 */
export function projectGeoDetailLayers(
  layers: GeoDetailLayer[],
  projection: GeoProjection | GeoIdentityTransform,
  context: GeoProjectionContext,
  options: MapTopologyOptions = {},
): GeoDetailLayerLayout[] {
  const used = new Set<string>(),
    path = geoPath(projection);
  return layers.map((layer) => {
    uniqueId(layer.id, used);
    if (
      !Number.isFinite(layer.minZoom) ||
      layer.minZoom < 1 ||
      (layer.maxZoom !== undefined &&
        (!Number.isFinite(layer.maxZoom) || layer.maxZoom < layer.minZoom))
    )
      fail('GEO_DETAIL_ZOOM', 'Detail zoom bounds must be finite, at least 1 and ordered.', {
        id: layer.id,
      });
    if (context.space === 'source') {
      if (!context.sourcePlane?.trim() || layer.sourcePlane !== context.sourcePlane)
        fail(
          'GEO_SOURCE_PLANE',
          'Identity detail requires equal, nonempty primary/detail sourcePlane assertions.',
          { id: layer.id },
        );
    } else if (layer.sourcePlane !== undefined)
      fail('GEO_SOURCE_PLANE', 'Geographic detail cannot assert a preprojected source plane.', {
        id: layer.id,
      });
    const source = decodeGeoViewSource(layer.features, layer.objectKey, options);
    if (
      context.space === 'geographic' &&
      !source.collection.features.every((f) => geographicCoordinates(f.geometry))
    )
      fail(
        'GEO_SOURCE_PLANE',
        'Geographic detail contains coordinates outside longitude/latitude bounds.',
        { id: layer.id },
      );
    return {
      id: layer.id,
      minZoom: layer.minZoom,
      ...(layer.maxZoom !== undefined ? { maxZoom: layer.maxZoom } : {}),
      paths: source.collection.features.flatMap((feature) => {
        const d = path(feature);
        return d ? [d] : [];
      }),
    };
  });
}
/**
 * Resolve the inset's projection name in the primary source's coordinate space.
 * @throws GeoViewGeometryError when the inset changes the primary coordinate space.
 */
export function resolveGeoInsetProjection(
  inset: GeoInset,
  context: GeoProjectionContext,
): GeoProjectionContext {
  const projection = projectionName(inset.projection ?? context.projection);
  if ((context.space === 'source') !== (projection === 'identity'))
    fail(
      'GEO_INSET_PROJECTION',
      'Inset projection must preserve the primary geographic/source coordinate space.',
      { id: inset.id, projection },
    );
  return { ...context, projection };
}
export function selectGeoInsetFeatures<
  T extends { id?: string | number; properties?: Record<string, unknown> | null },
>(features: T[], insets: GeoInset[]): { root: T[]; views: Map<string, T[]> } {
  const used = new Set<string>(),
    byId = new Map<string, T[]>(),
    removed = new Set<string>(),
    views = new Map<string, T[]>();
  const featureId = (feature: T) => feature.id;
  for (const f of features)
    if (featureId(f) !== undefined) {
      const key = String(featureId(f));
      byId.set(key, [...(byId.get(key) ?? []), f]);
    }
  for (const inset of insets) {
    uniqueId(inset.id, used);
    if (!inset.label?.trim() || !inset.featureIds?.length)
      fail(
        'GEO_INSET_COVERAGE',
        'An inset needs a readable label and explicit nonempty feature coverage.',
        { id: inset.id },
      );
    const ids = new Set<string>();
    const selected = inset.featureIds.map((id) => {
      const key = String(id);
      if (ids.has(key))
        fail('GEO_INSET_REFERENCE', `Inset feature "${key}" is repeated.`, { id: inset.id });
      ids.add(key);
      const found = byId.get(key);
      if (!found?.length)
        fail('GEO_INSET_REFERENCE', `Inset feature "${key}" is missing.`, { id: inset.id });
      if (found.length !== 1)
        fail('GEO_INSET_REFERENCE', `Inset feature "${key}" is ambiguous.`, { id: inset.id });
      if (inset.removeFromMain !== false) removed.add(key);
      return found[0];
    });
    views.set(inset.id, selected);
  }
  return {
    root: features.filter((f) => featureId(f) === undefined || !removed.has(String(featureId(f)))),
    views,
  };
}
export function selectGeoInsetPoints<T extends Record<string, unknown>>(
  rows: T[],
  inset: GeoInset,
  keyField?: string,
): T[] {
  if (!inset.pointIds?.length) return [];
  if (!keyField)
    fail('GEO_INSET_POINT_KEY', 'Inset pointIds require an explicit points.key field.', {
      id: inset.id,
    });
  const byId = new Map<string, T[]>();
  for (const row of rows) {
    const value = row[keyField];
    if ((typeof value === 'number' && Number.isFinite(value)) || typeof value === 'string') {
      const key = String(value);
      byId.set(key, [...(byId.get(key) ?? []), row]);
    }
  }
  const used = new Set<string>();
  return inset.pointIds.map((id) => {
    const key = String(id),
      found = byId.get(key);
    if (used.has(key)) fail('GEO_INSET_POINT_KEY', `Inset point key "${key}" is repeated.`);
    used.add(key);
    if (!found?.length) fail('GEO_INSET_POINT_KEY', `Inset point key "${key}" is missing.`);
    if (found.length !== 1) fail('GEO_INSET_POINT_KEY', `Inset point key "${key}" is ambiguous.`);
    return found[0];
  });
}

/**
 * Project an inset's feature points and explicitly selected coordinate points.
 * @throws GeoViewGeometryError when the inset cannot project an explicitly requested coordinate point.
 */
export function projectGeoInsetPoints(
  templates: PointViewTemplate[],
  features: GeoJSON.Feature[],
  coordinateRows: Record<string, unknown>[] | undefined,
  projection: GeoProjection | GeoIdentityTransform,
  insetId: string,
): { points: GeoMapPointMark[]; dropped: PointViewTemplate[] } {
  const regions = new Set(features);
  const rows = new Set(coordinateRows);
  const projectPoint = createPointProjector(projection);
  const points: GeoMapPointMark[] = [];
  const dropped: PointViewTemplate[] = [];
  for (const template of templates) {
    const { mark, location } = template;
    const isCoordinate = Array.isArray(location);
    if (isCoordinate ? !rows.has(mark.data) : !regions.has(location)) continue;
    const center = projectPoint(location);
    if (center) {
      points.push({ ...mark, cx: center.x, cy: center.y });
    } else if (isCoordinate) {
      fail('GEO_INSET_POINT', `Inset ${insetId} cannot project an explicitly requested point.`);
    } else {
      dropped.push(template);
    }
  }
  points.sort((a, b) => b.r - a.r);
  return { points: points.map((mark, index) => ({ ...mark, animationIndex: index })), dropped };
}

/** The narrowest inset an author may request, and the floor the short-chart scale-down stops at. */
export const GEO_INSET_MIN_WIDTH = 32;

export interface GeoInsetViewport {
  viewId: string;
  frame: Rect;
  viewport: Rect;
  labelBounds: Rect;
}

/** Whether an error is a well-formed inset plan that did not fit, rather than an invalid inset. */
function isInsetSizeFailure(error: unknown): boolean {
  if (!(error instanceof GeoViewGeometryError) || error.code !== 'GEO_INSET_SPACE') return false;
  return error.context?.reason === 'width' || error.context?.reason === 'height';
}

/**
 * Pack inset shelves along the bottom of the frame and give the rest to the root view.
 * @throws GeoViewGeometryError with `context.reason` 'width' or 'height' when well-formed insets
 * do not fit, and without a reason when an inset or the frame is invalid at any size.
 */
export function planGeoInsetViewports(
  frame: Rect,
  entries: Array<{ inset: GeoInset; labelHeight: number }>,
  options: { gap?: number; aspectRatio?: number; minRootHeight?: number } = {},
): { rootViewport: Rect; insets: GeoInsetViewport[]; reservedHeight: number } {
  const gap = options.gap ?? 12,
    ratio = options.aspectRatio ?? 0.65,
    minRoot = options.minRootHeight ?? 48;
  if (
    ![frame.x, frame.y, frame.width, frame.height, gap, ratio, minRoot].every(Number.isFinite) ||
    frame.width <= 0 ||
    frame.height <= 0 ||
    gap < 0 ||
    ratio <= 0 ||
    minRoot <= 0
  )
    fail('GEO_INSET_SPACE', 'Inset space requires a finite positive frame and sizing options.');
  // Validate every entry before packing so an invalid inset never reads as a size failure.
  const used = new Set<string>();
  for (const { inset, labelHeight } of entries) {
    uniqueId(inset.id, used);
    if (
      !inset.label?.trim() ||
      !Number.isFinite(labelHeight) ||
      labelHeight <= 0 ||
      !Number.isFinite(inset.width) ||
      inset.width < GEO_INSET_MIN_WIDTH
    )
      fail('GEO_INSET_SPACE', 'Invalid measured inset label or width.', { id: inset.id });
    if (inset.placement !== 'bottom-left' && inset.placement !== 'bottom-right')
      fail('GEO_INSET_SPACE', 'Unknown inset placement.', { id: inset.id });
  }
  const rows: Array<{
    height: number;
    left: number;
    right: number;
    items: Array<{ entry: (typeof entries)[number]; x: number; width: number; height: number }>;
  }> = [];
  for (const entry of entries) {
    const { inset, labelHeight } = entry;
    if (inset.width > frame.width)
      fail('GEO_INSET_SPACE', `Inset ${inset.id} is wider than the map frame.`, {
        id: inset.id,
        reason: 'width',
      });
    let row = rows.find(
      (r) => frame.width - r.left - r.right >= inset.width + (r.items.length ? gap : 0),
    );
    if (!row) {
      row = { height: 0, left: 0, right: 0, items: [] };
      rows.push(row);
    }
    const height = inset.width * ratio + labelHeight + gap;
    const additionalGap =
      inset.placement === 'bottom-right' ? (row.right > 0 ? gap : 0) : row.left > 0 ? gap : 0;
    let x: number;
    if (inset.placement === 'bottom-right') {
      x = frame.width - row.right - inset.width - additionalGap;
      row.right += inset.width + additionalGap;
    } else {
      x = row.left + additionalGap;
      row.left += inset.width + additionalGap;
    }
    row.items.push({ entry, x, width: inset.width, height });
    row.height = Math.max(row.height, height);
  }
  const reservedHeight = rows.reduce((sum, row) => sum + row.height + gap, 0);
  if (frame.height - reservedHeight < minRoot)
    fail(
      'GEO_INSET_SPACE',
      'Insufficient space for all authored inset views and the primary map.',
      { reason: 'height', reservedHeight, availableHeight: frame.height },
    );
  const insets: GeoInsetViewport[] = [];
  let bottom = frame.y + frame.height;
  for (const row of rows) {
    const y = bottom - row.height;
    for (const item of row.items) {
      const labelHeight = item.entry.labelHeight;
      const f = { x: frame.x + item.x, y, width: item.width, height: row.height };
      insets.push({
        viewId: item.entry.inset.id,
        frame: f,
        labelBounds: { x: f.x, y: f.y, width: f.width, height: labelHeight },
        viewport: {
          x: f.x,
          y: f.y + labelHeight + gap,
          width: f.width,
          height: f.height - labelHeight - gap,
        },
      });
    }
    bottom = y - gap;
  }
  // Keep author order independent of shelf packing.
  const order = new Map(entries.map((e, i) => [e.inset.id, i]));
  insets.sort((a, b) => order.get(a.viewId)! - order.get(b.viewId)!);
  return {
    rootViewport: { ...frame, height: frame.height - reservedHeight },
    insets,
    reservedHeight,
  };
}

/** A measured inset caption: its reserved height plus whatever the caller draws with it. */
export interface GeoInsetCaptionEntry {
  inset: GeoInset;
  labelHeight: number;
}

/** Measures an inset's caption when the inset is drawn at `width`. */
export type MeasureGeoInsetCaption<E extends GeoInsetCaptionEntry> = (
  inset: GeoInset,
  width: number,
) => E;

/** Insets fitted into a map frame, with what had to give way. */
export interface GeoInsetFit<E extends GeoInsetCaptionEntry> {
  /** Undefined when the frame has no positive area, so no view can be planned. */
  viewFrame: ReturnType<typeof planGeoInsetViewports> | undefined;
  /** Caption entries of the drawn insets, measured at their planned widths. */
  captions: Map<string, E>;
  scaled: Array<{ id: string; authoredWidth: number; width: number }>;
  /** Authored insets that are not drawn at all, in author order. */
  dropped: GeoInset[];
}

/** Scale factors tried after the authored widths: 1, 0.95, ... 0, each clamped to the floor. */
const SCALE_STEPS = 20;

/**
 * A scaled or reduced inset set must leave the main map at least this share of the frame height.
 * Without it the scan keeps the widest inset that leaves the 48px root minimum, which on a short
 * chart draws a territory larger than the country it belongs to. Authored widths are not held to it.
 */
const FALLBACK_MIN_ROOT_SHARE = 0.5;

/** Plans one candidate set of inset widths, or returns undefined when it does not fit. */
function planInsetCandidate<E extends GeoInsetCaptionEntry>(
  area: Rect,
  insets: GeoInset[],
  widthOf: (inset: GeoInset) => number,
  caption: MeasureGeoInsetCaption<E>,
  minRootHeight?: number,
) {
  const entries = insets.map((inset) => {
    const width = widthOf(inset);
    return { ...caption(inset, width), inset: { ...inset, width } };
  });
  try {
    return { entries, viewFrame: planGeoInsetViewports(area, entries, { minRootHeight }) };
  } catch (error) {
    if (isInsetSizeFailure(error)) return undefined;
    throw error;
  }
}

function insetFit<E extends GeoInsetCaptionEntry>(
  authored: GeoInset[],
  planned: { entries: E[]; viewFrame: GeoInsetFit<E>['viewFrame'] },
): GeoInsetFit<E> {
  const plannedWidth = new Map(planned.entries.map((entry) => [entry.inset.id, entry.inset.width]));
  return {
    viewFrame: planned.viewFrame,
    captions: new Map(planned.entries.map((entry) => [entry.inset.id, entry])),
    scaled: authored.flatMap(({ id, width: authoredWidth }) => {
      const width = plannedWidth.get(id);
      return width !== undefined && width !== authoredWidth ? [{ id, authoredWidth, width }] : [];
    }),
    dropped: authored.filter((inset) => !plannedWidth.has(inset.id)),
  };
}

/**
 * Fit authored insets into a map frame. Authored widths win when they fit; otherwise the insets
 * scale down together toward GEO_INSET_MIN_WIDTH, and when even that fails, insets drop from the
 * last authored one back. Captions are re-measured at every candidate width because a narrower
 * caption can wrap to an extra line, so fit is not monotonic in width and the scan is linear.
 * With `fallback: false` only the authored widths are tried.
 * @throws GeoViewGeometryError when an inset is invalid at any size.
 */
export function fitGeoInsetViewports<E extends GeoInsetCaptionEntry>(
  area: Rect,
  insets: GeoInset[],
  measureCaption: MeasureGeoInsetCaption<E>,
  { fallback = true }: { fallback?: boolean } = {},
): GeoInsetFit<E> | undefined {
  const measured = new Map<string, E>();
  const caption = (inset: GeoInset, width: number) => {
    const key = `${inset.id}\u0000${width}`;
    let entry = measured.get(key);
    if (!entry) {
      entry = measureCaption(inset, width);
      measured.set(key, entry);
    }
    return entry;
  };
  const authored = planInsetCandidate(area, insets, (inset) => inset.width, caption);
  if (authored) return insetFit(insets, authored);
  if (!fallback) return undefined;
  const maxWidth = Math.max(area.width, GEO_INSET_MIN_WIDTH);
  const minRootHeight = Math.max(48, area.height * FALLBACK_MIN_ROOT_SHARE);
  for (let kept = insets.length; kept > 0; kept--) {
    const candidates = insets.slice(0, kept);
    for (let step = 0; step <= SCALE_STEPS; step++) {
      const factor = 1 - step / SCALE_STEPS;
      const widthOf = (inset: GeoInset) =>
        Math.min(Math.max(Math.round(inset.width * factor), GEO_INSET_MIN_WIDTH), maxWidth);
      const plan = planInsetCandidate(area, candidates, widthOf, caption, minRootHeight);
      if (plan) return insetFit(insets, plan);
      if (candidates.every((inset) => widthOf(inset) === GEO_INSET_MIN_WIDTH)) break;
    }
  }
  return insetFit(insets, {
    entries: [],
    viewFrame: { rootViewport: { ...area }, insets: [], reservedHeight: 0 },
  });
}

/**
 * Plan the map frame and fit its insets. Authored widths are tried first, then with the point
 * shape row dropped; when neither fits, the insets scale down or drop on the full frame, whether
 * or not a legend sits beside or yielded to the map. A frame with no positive area drops every
 * inset and plans no views.
 * @throws GeoViewGeometryError when an inset is invalid at any size.
 */
export function planGeoMapInsetFrame<E extends GeoInsetCaptionEntry>(
  planFrame: (dropShapeRow: boolean) => ReturnType<typeof planGeoMapFrame>,
  insets: GeoInset[] | undefined,
  canDropShapeRow: boolean,
  measureCaption: MeasureGeoInsetCaption<E>,
): {
  frame: ReturnType<typeof planGeoMapFrame>;
  fit: GeoInsetFit<E> | undefined;
  shapeRowDropped: boolean;
} {
  const frame = planFrame(false);
  if (!insets) return { frame, fit: undefined, shapeRowDropped: false };
  const area = (planned: typeof frame) => ({
    x: 0,
    y: 0,
    width: planned.area.width,
    height: planned.area.height,
  });
  if (!(frame.area.width > 0 && frame.area.height > 0))
    return {
      frame,
      fit: { viewFrame: undefined, captions: new Map(), scaled: [], dropped: [...insets] },
      shapeRowDropped: false,
    };
  const authored = fitGeoInsetViewports(area(frame), insets, measureCaption, { fallback: false });
  if (authored) return { frame, fit: authored, shapeRowDropped: false };
  if (canDropShapeRow && insets.length && !frame.sideLegend && !frame.legendDropped) {
    const reduced = planFrame(true);
    const retry = fitGeoInsetViewports(area(reduced), insets, measureCaption, { fallback: false });
    if (retry) return { frame: reduced, fit: retry, shapeRowDropped: true };
  }
  return {
    frame,
    fit: fitGeoInsetViewports(area(frame), insets, measureCaption)!,
    shapeRowDropped: false,
  };
}

/** The warnings for insets that were scaled or dropped to fit a short or narrow chart. */
export function geoInsetFallbackWarnings(
  fit: Pick<GeoInsetFit<GeoInsetCaptionEntry>, 'scaled' | 'dropped'>,
  pointRowCount: (inset: GeoInset) => number,
): Array<{ id: string; code: string; message: string; context: Record<string, unknown> }> {
  return [
    ...fit.scaled.map(({ id, authoredWidth, width }) => ({
      id,
      code: 'GEO_INSET_SCALED',
      message: `Inset "${id}" was drawn ${width}px wide instead of ${authoredWidth}px so it fits the map.`,
      context: { id, authoredWidth, width },
    })),
    ...fit.dropped.map((inset) => {
      const featureIds = inset.featureIds.map(String);
      const pointRows = pointRowCount(inset);
      return {
        id: inset.id,
        code: 'GEO_INSET_DROPPED',
        message:
          `Inset "${inset.id}" (features ${featureIds.join(', ')}) was not drawn: the map is too ` +
          `small for it even at ${GEO_INSET_MIN_WIDTH}px wide. Make the chart taller or remove the inset.`,
        context: { id: inset.id, featureIds, pointRows },
      };
    }),
  ];
}

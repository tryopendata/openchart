import type {
  CompileWarning,
  GeoMapPointMark,
  GeoMapPointsLayer,
  Point,
} from '@opendata-ai/openchart-core';
import { type GeoPath, type GeoPermissibleObjects, geoArea, geoPath } from 'd3-geo';
import { finiteNumber } from '../data/finite-number';
import { suggestNormalization } from './join';
import {
  captureGeoLabelGeometry,
  type LabelProjection,
  streamingCanonicalAnchor,
} from './label-geometry';

/** A feature a point row can be placed on. */
export interface AnchorFeature {
  id?: string | number;
  properties: Record<string, unknown>;
}

/** Point matches in input row order and any unmatched-key warnings. */
export interface PointFeatureMatch<F extends AnchorFeature> {
  /** The matched feature per row, in row order; `undefined` for a row that matched nothing or has no usable value. */
  features: Array<F | undefined>;
  /** `UNMATCHED_POINT_KEYS` when a row names a region the boundaries do not have. */
  warnings: CompileWarning[];
}

/**
 * Match point rows by exact key, then by a unique case-insensitive key.
 * A shared key is ambiguous unless `geometryOf` can rank its features by area.
 * @throws Any error propagated by the supplied geometry accessor.
 */
export function matchPointRowsToFeatures<F extends AnchorFeature>(
  rows: ReadonlyArray<Record<string, unknown>>,
  field: string,
  features: ReadonlyArray<F>,
  idField: string,
  geometryOf?: (feature: F) => GeoPermissibleObjects,
): PointFeatureMatch<F> {
  const groups = groupFeaturesByKey(features, idField);
  const exact = new Map<string, F | undefined>();
  const folded = new Map<string, F | undefined>();
  for (const [key, group] of groups) {
    const feature = largestFeature(group, geometryOf);
    const lower = key.toLowerCase();
    exact.set(key, feature);
    folded.set(lower, folded.has(lower) ? undefined : feature);
  }

  const keys: string[] = [];
  const matched = rows.map((row) => {
    const value = row?.[field];
    if (!isPointFeatureKey(value)) return undefined;
    const key = String(value);
    const feature = exact.get(key) ?? folded.get(key.toLowerCase());
    if (!feature) keys.push(key);
    return feature;
  });
  const warnings = keys.length ? [unmatchedPointWarning(keys, [...groups.keys()].slice(0, 3))] : [];
  return { features: matched, warnings };
}

function groupFeaturesByKey<F extends AnchorFeature>(features: ReadonlyArray<F>, idField: string) {
  const groups = new Map<string, F[]>();
  for (const feature of features) {
    const property =
      idField !== 'id' && Object.hasOwn(feature.properties, idField)
        ? feature.properties[idField]
        : undefined;
    const value = property ?? feature.id;
    if (!isPointFeatureKey(value)) continue;
    const key = String(value);
    const group = groups.get(key);
    if (group) group.push(feature);
    else groups.set(key, [feature]);
  }
  return groups;
}

function largestFeature<F extends AnchorFeature>(
  group: F[],
  geometryOf: ((feature: F) => GeoPermissibleObjects) | undefined,
): F | undefined {
  if (group.length === 1) return group[0];
  if (!geometryOf) return undefined;
  let largest = group[0];
  let largestArea = -Infinity;
  for (const feature of group) {
    const area = geoArea(geometryOf(feature));
    if (area > largestArea) {
      largest = feature;
      largestArea = area;
    }
  }
  return largest;
}

function unmatchedPointWarning(keys: string[], sampleFeatureKeys: string[]): CompileWarning {
  const sample = keys.slice(0, 5).join(', ');
  const remaining = keys.length > 5 ? ` (and ${keys.length - 5} more)` : '';
  const suggestion = suggestNormalization(keys, sampleFeatureKeys);
  return {
    code: 'UNMATCHED_POINT_KEYS',
    message: `${keys.length} point row(s) matched no geo feature. Keys: ${sample}${remaining}.${suggestion ? ` ${suggestion}` : ''}`,
    context: { keys },
  };
}

/**
 * Place a point on a feature in the projection's pixel space.
 * Try the whole feature's interior, then its polygon parts by projected area.
 * Fall back to the bounds center of the largest drawn part.
 * Return `undefined` when the feature cannot be drawn.
 */
export function featureAnchor(
  feature: GeoPermissibleObjects,
  projection: LabelProjection,
): Point | undefined {
  const interior = interiorAnchor(feature, projection);
  if (interior) return interior;

  const path = geoPath(projection);
  const parts = polygonParts(feature)
    .map((part) => ({ part, area: path.area(part) }))
    .sort((a, b) => b.area - a.area);
  for (const { part } of parts) {
    const anchor = interiorAnchor(part, projection);
    if (anchor) return anchor;
  }
  for (const { part } of parts) {
    const center = drawnBoundsCenter(part, path);
    if (center) return center;
  }
  return drawnBoundsCenter(feature, path);
}

function interiorAnchor(feature: GeoPermissibleObjects, projection: LabelProjection) {
  const id = 'id' in feature ? String(feature.id) : '';
  const { canonicalAnchor, bounds } = captureGeoLabelGeometry(id, feature, projection);
  if (canonicalAnchor || bounds.width <= 0 || bounds.height <= 0) return canonicalAnchor;
  return streamingCanonicalAnchor(feature, projection, bounds);
}

function polygonParts(feature: GeoPermissibleObjects): GeoJSON.Polygon[] {
  const geometry = 'geometry' in feature ? feature.geometry : feature;
  if (geometry?.type !== 'MultiPolygon' || !('coordinates' in geometry)) return [];
  return geometry.coordinates.map((coordinates) => ({ type: 'Polygon', coordinates }));
}

function drawnBoundsCenter(feature: GeoPermissibleObjects, path: GeoPath): Point | undefined {
  if (!path(feature)) return undefined;
  const [[left, top], [right, bottom]] = path.bounds(feature);
  if (![left, top, right, bottom].every(Number.isFinite)) return undefined;
  return { x: left / 2 + right / 2, y: top / 2 + bottom / 2 };
}

/** Whether a row value can name a feature. */
export function isPointFeatureKey(value: unknown): value is string | number {
  return typeof value === 'string' ? value.trim() !== '' : Number.isFinite(value);
}

/** A point's source coordinates or the feature it anchors to. */
export type PointLocation = [number, number] | GeoJSON.Feature;

/** A point's paint, row and placement before projection into a view. */
export interface PointViewTemplate {
  mark: GeoMapPointMark;
  location: PointLocation;
}

/** Resolve point locations in source row order without changing the point rows. */
export function pointLocations(
  points: GeoMapPointsLayer,
  features: GeoJSON.Feature[],
  idField: string,
): { locations: Array<PointLocation | undefined>; warnings: CompileWarning[] } {
  if (points.feature) {
    const candidates = features.map((feature) => ({
      feature,
      id: feature.id,
      properties: feature.properties ?? {},
    }));
    const matched = matchPointRowsToFeatures(
      points.data,
      points.feature.field,
      candidates,
      idField,
      ({ feature }) => feature,
    );
    return {
      locations: matched.features.map((match) => match?.feature),
      warnings: matched.warnings,
    };
  }
  const { longitude, latitude } = points;
  const locations = points.data.map((row): PointLocation | undefined => {
    if (!longitude || !latitude) return undefined;
    const lon = finiteNumber(row?.[longitude.field]);
    const lat = finiteNumber(row?.[latitude.field]);
    return lon === undefined || lat === undefined ? undefined : [lon, lat];
  });
  return { locations, warnings: [] };
}

/** Project points into one view, reusing the anchor for rows that share a feature. */
export function createPointProjector(projection: LabelProjection) {
  const anchors = new Map<GeoJSON.Feature, Point | undefined>();
  return (location: PointLocation): Point | undefined => {
    if (Array.isArray(location)) {
      const center = projection(location);
      return center?.every(Number.isFinite) ? { x: center[0], y: center[1] } : undefined;
    }
    if (!anchors.has(location)) anchors.set(location, featureAnchor(location, projection));
    return anchors.get(location);
  };
}

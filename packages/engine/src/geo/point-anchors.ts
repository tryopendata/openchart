import type {
  CompileWarning,
  GeoMapPointMark,
  GeoMapPointsLayer,
  Point,
} from '@opendata-ai/openchart-core';
import type { GeoPermissibleObjects } from 'd3-geo';
import { finiteNumber } from '../data/finite-number';
import {
  captureGeoLabelGeometry,
  type LabelProjection,
  streamingCanonicalAnchor,
} from './label-geometry';

/** A feature a point row can be placed on. */
export interface AnchorFeature {
  id: string | number;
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
 * Match point rows to features the way the choropleth join does: the row's
 * `field` value against `feature.id` when `idField` is `'id'`, otherwise
 * against `properties[idField]` falling back to the id; exact first, then a
 * unique case-insensitive match.
 */
export function matchPointRowsToFeatures<F extends AnchorFeature>(
  rows: ReadonlyArray<Record<string, unknown>>,
  field: string,
  features: ReadonlyArray<F>,
  idField: string,
): PointFeatureMatch<F> {
  const exact = new Map<string, F | undefined>();
  const folded = new Map<string, F | undefined>();
  for (const feature of features) {
    const property =
      idField !== 'id' && Object.hasOwn(feature.properties, idField)
        ? feature.properties[idField]
        : undefined;
    const value = property ?? feature.id;
    if (!isPointFeatureKey(value)) continue;
    const key = String(value);
    const lower = key.toLowerCase();
    exact.set(key, exact.has(key) ? undefined : feature);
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
  const warnings: CompileWarning[] = [];
  if (keys.length) {
    const sample = keys.slice(0, 5).join(', ');
    const remaining = keys.length > 5 ? ` (and ${keys.length - 5} more)` : '';
    warnings.push({
      code: 'UNMATCHED_POINT_KEYS',
      message: `${keys.length} point row(s) matched no geo feature. Keys: ${sample}${remaining}.`,
      context: { keys },
    });
  }
  return { features: matched, warnings };
}

/**
 * The feature's interior anchor in the projection's pixel space: the anchor a
 * centered label uses, inside the largest projected part. `undefined` when the
 * projection cannot place the feature.
 */
export function featureAnchor(
  feature: GeoPermissibleObjects,
  projection: LabelProjection,
): Point | undefined {
  const id = 'id' in feature ? String(feature.id) : '';
  const { canonicalAnchor, bounds } = captureGeoLabelGeometry(id, feature, projection);
  if (canonicalAnchor || bounds.width <= 0 || bounds.height <= 0) return canonicalAnchor;
  return streamingCanonicalAnchor(feature, projection, bounds);
}

/** Whether a row value can name a feature. */
export function isPointFeatureKey(value: unknown): value is string | number {
  return typeof value === 'string' || typeof value === 'number';
}

/** A point's source coordinates or the region whose interior anchors it. */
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
      id: feature.id ?? String(feature.id),
      properties: feature.properties ?? {},
    }));
    const matched = matchPointRowsToFeatures(
      points.data,
      points.feature.field,
      candidates,
      idField,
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

/** Project points into one view, reusing the interior anchor for rows that share a feature. */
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

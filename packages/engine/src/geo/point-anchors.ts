import type { CompileWarning, Point } from '@opendata-ai/openchart-core';
import type { GeoPermissibleObjects } from 'd3-geo';
import type { LabelProjection } from './label-geometry';

/** A feature a point row can be placed on. */
export interface AnchorFeature {
  id: string | number;
  properties: Record<string, unknown>;
}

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
  _rows: ReadonlyArray<Record<string, unknown>>,
  _field: string,
  _features: ReadonlyArray<F>,
  _idField: string,
): PointFeatureMatch<F> {
  throw new Error('matchPointRowsToFeatures is not implemented');
}

/**
 * The feature's interior anchor in the projection's pixel space: the anchor a
 * centered label uses, inside the largest projected part. `undefined` when the
 * projection cannot place the feature.
 */
export function featureAnchor(
  _feature: GeoPermissibleObjects,
  _projection: LabelProjection,
): Point | undefined {
  throw new Error('featureAnchor is not implemented');
}

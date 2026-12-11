import type { DataRow, EncodingChannel, GeoMapLinesLayer } from '@opendata-ai/openchart-core';
import { geoCentroid, geoContains } from 'd3-geo';
import { type LabelProjection, ringContains } from './label-geometry';
import type { ScreenPoint } from './line-geometry';
import type { LineLayerContext } from './lines';
import {
  createPointProjector,
  matchPointRowsToFeatures,
  type PointLocation,
} from './point-anchors';

interface LineEnd {
  feature?: EncodingChannel;
  longitude?: EncodingChannel;
  latitude?: EncodingChannel;
}

export function lineEndChannels(layer: GeoMapLinesLayer): [LineEnd, LineEnd] {
  return [
    { feature: layer.feature, longitude: layer.longitude, latitude: layer.latitude },
    { feature: layer.feature2, longitude: layer.longitude2, latitude: layer.latitude2 },
  ];
}

/** Row cells may have no valid string coercion, even in JSON (e.g. {toString: null}). */
export function lineValueText(value: unknown): string | undefined {
  try {
    return String(value);
  } catch {
    return undefined;
  }
}

export function lineEndText(row: DataRow, end: LineEnd, separator = ', '): string {
  const text = (channel: EncodingChannel | undefined) => {
    const value = channel && row?.[channel.field];
    return value == null ? '?' : (lineValueText(value) ?? '?');
  };
  if (end.feature) return text(end.feature);
  const longitude = text(end.longitude);
  const latitude = text(end.latitude);
  return `${longitude}${separator}${latitude}`;
}

export function lineSizeValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function coordinateValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function lineLocations(
  rows: DataRow[],
  end: LineEnd,
  ctx: LineLayerContext,
): Array<PointLocation | undefined> {
  const { feature, longitude, latitude } = end;
  if (feature) {
    const candidates = ctx.features.map((region) => ({
      feature: region,
      id: region.id,
      properties: region.properties ?? {},
    }));
    // The caller reports failures together with the other unplaced line rows.
    const matched = matchPointRowsToFeatures(
      rows,
      feature.field,
      candidates,
      ctx.idField,
      (r) => r.feature,
    );
    return matched.features.map((match) => match?.feature);
  }
  return rows.map((row) => {
    if (!longitude || !latitude) return undefined;
    const lon = coordinateValue(row?.[longitude.field]);
    const lat = coordinateValue(row?.[latitude.field]);
    return lon === undefined || lat === undefined ? undefined : [lon, lat];
  });
}

export function resolveLineEnds(layer: GeoMapLinesLayer, ctx: LineLayerContext) {
  const channels = lineEndChannels(layer);
  const [starts, ends] = channels.map((end) => lineLocations(layer.data, end, ctx));
  const projectPoint = createPointProjector(ctx.projection);
  const coordinates = new Map<GeoJSON.Feature, [number, number]>();

  function project(location: PointLocation | undefined): ScreenPoint | undefined {
    if (!location || (Array.isArray(location) && ctx.isRemovedLocation(location))) return undefined;
    return projectPoint(location);
  }

  function lonLat(location: PointLocation, point: ScreenPoint): [number, number] {
    if (Array.isArray(location)) return location;
    const known = coordinates.get(location);
    if (known) return known;
    const fromAnchor = ctx.projection.invert?.([point.x, point.y]);
    const value = fromAnchor?.every(Number.isFinite) ? fromAnchor : geoCentroid(location);
    coordinates.set(location, value);
    return value;
  }

  return { channels, starts, ends, project, lonLat };
}

/** A direct d3 point projection bypasses clips, including Mercator's polar limit. */
export function createClippedLineProjector(projection: LabelProjection) {
  let projected: ScreenPoint | null = null;
  const stream = projection.stream({
    point(x, y) {
      if (Number.isFinite(x) && Number.isFinite(y)) projected = { x, y };
    },
    lineStart() {},
    lineEnd() {},
    polygonStart() {},
    polygonEnd() {},
    sphere() {},
  });
  return ([lon, lat]: [number, number]) => {
    projected = null;
    stream.point(lon, lat);
    return projected;
  };
}

function planarPolygons(geometry: GeoJSON.Geometry | null): GeoJSON.Position[][][] {
  if (geometry?.type === 'Polygon') return [geometry.coordinates];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates;
  if (geometry?.type === 'GeometryCollection') return geometry.geometries.flatMap(planarPolygons);
  return [];
}

/** Test coordinates against the actual regions removed from the primary view. */
export function removedLineLocation(features: GeoJSON.Feature[], planar: boolean) {
  if (!planar)
    return (position: [number, number]) => features.some((region) => geoContains(region, position));
  const polygons = features
    .flatMap(({ geometry }) => planarPolygons(geometry))
    .map((polygon) => polygon.map((ring) => ring.map(([x, y]) => ({ x, y }))));
  return ([x, y]: [number, number]) => {
    const point = { x, y };
    return polygons.some(
      ([exterior, ...holes]) =>
        exterior &&
        ringContains(exterior, point) &&
        !holes.some((hole) => ringContains(hole, point)),
    );
  };
}

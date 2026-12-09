import type { GeoMapProjectionSpec } from '@opendata-ai/openchart-core';
import { geoArea } from 'd3-geo';
import type {
  Feature,
  FeatureCollection,
  GeoJsonProperties,
  Geometry,
  Polygon,
  Position,
} from 'geojson';
import { feature as topoFeature } from 'topojson-client';
import { topology as buildTopology } from 'topojson-server';
import type { GeometryObject, Topology } from 'topojson-specification';
import { projectionName, resolveDefaultProjection } from './projections';

/** How a boundary source is read. */
export interface MapTopologyOptions {
  /**
   * Property that identifies a feature. A GeoJSON feature with no top-level `id`
   * takes its id from this property, and from its position when the property is
   * missing too. Defaults to `'id'`.
   */
  idField?: string;
  /**
   * Reverse rings that are wound the wrong way for d3-geo, which would otherwise
   * cover the globe outside the region. Defaults to true; pass false for a polygon
   * that really is larger than a hemisphere.
   */
  rewind?: boolean;
}

/**
 * The conversion options a map spec's `geo` block asks for. A map that names the
 * `identity` projection draws planar coordinates, where winding has no meaning, so
 * nothing is rewound.
 */
export function mapTopologyOptions(geo: {
  idField?: string;
  rewind?: boolean;
  projection?: GeoMapProjectionSpec | null;
}): MapTopologyOptions {
  const planar = geo.projection != null && projectionName(geo.projection) === 'identity';
  return { idField: geo.idField, rewind: geo.rewind !== false && !planar };
}

/** A boundary source ready to draw. */
export interface ResolvedMapTopology {
  topology: Topology;
  /** Ids of the features that had a ring reversed, in source order. */
  rewound: Array<string | number>;
}

type GeoJSONSource = FeatureCollection | Feature | Geometry;
type BoundarySource = Topology | GeoJSONSource;

const HEMISPHERE_AREA = 2 * Math.PI;
const DEGENERATE_RING_AREA = 1e-12;
let topologyCache: WeakMap<object, Map<string, ResolvedMapTopology>> | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function positions(value: unknown, depth: number): boolean {
  if (!Array.isArray(value)) return false;
  if (depth === 0) return value.length >= 2 && value.every(Number.isFinite);
  return value.every((child) => positions(child, depth - 1));
}

function validArcIndexes(value: unknown, depth: number, arcCount: number): boolean {
  if (!Array.isArray(value)) return false;
  if (depth > 0) return value.every((child) => validArcIndexes(child, depth - 1, arcCount));
  return (
    value.length > 0 &&
    value.every((index) => Number.isInteger(index) && index >= -arcCount && index < arcCount)
  );
}

function positionLists(value: unknown, depth: number, minimum: number): boolean {
  if (!Array.isArray(value)) return false;
  if (depth > 0) return value.every((child) => positionLists(child, depth - 1, minimum));
  return value.length >= minimum && positions(value, 1);
}

function validGeometry(value: unknown, arcCount?: number): boolean {
  if (!isRecord(value)) return false;
  switch (value.type) {
    case 'GeometryCollection':
      return (
        Array.isArray(value.geometries) &&
        value.geometries.every((geometry) => validGeometry(geometry, arcCount))
      );
    case 'Point':
      return positions(value.coordinates, 0);
    case 'MultiPoint':
      return positions(value.coordinates, 1);
    case 'LineString':
      return arcCount === undefined
        ? positionLists(value.coordinates, 0, 2)
        : validArcIndexes(value.arcs, 0, arcCount);
    case 'MultiLineString':
      return arcCount === undefined
        ? positionLists(value.coordinates, 1, 2)
        : validArcIndexes(value.arcs, 1, arcCount);
    case 'Polygon':
      return arcCount === undefined
        ? positionLists(value.coordinates, 1, 4)
        : validArcIndexes(value.arcs, 1, arcCount);
    case 'MultiPolygon':
      return arcCount === undefined
        ? positionLists(value.coordinates, 2, 4)
        : validArcIndexes(value.arcs, 2, arcCount);
    default:
      return arcCount !== undefined && value.type === null;
  }
}

function isGeoJSONFeature(value: unknown): boolean {
  return (
    isRecord(value) &&
    value.type === 'Feature' &&
    (value.geometry === null || validGeometry(value.geometry))
  );
}

/** Check that a boundary source has the geometry structure needed to decode it. */
export function isMapBoundarySource(source: unknown): source is BoundarySource {
  if (!isRecord(source)) return false;
  if (source.type === 'FeatureCollection')
    return Array.isArray(source.features) && source.features.every(isGeoJSONFeature);
  if (source.type === 'Feature') return isGeoJSONFeature(source);
  if (source.type !== 'Topology') return validGeometry(source);

  const { arcs, objects, transform } = source;
  if (!Array.isArray(arcs) || !isRecord(objects)) return false;
  if (
    transform != null &&
    (!isRecord(transform) || !positions(transform.scale, 0) || !positions(transform.translate, 0))
  )
    return false;
  const geometries = Object.values(objects);
  return (
    geometries.length > 0 &&
    geometries.every((geometry) => validGeometry(geometry, arcs.length)) &&
    arcs.every((arc) => Array.isArray(arc) && arc.length > 0 && positions(arc, 1))
  );
}

function isFeatureId(value: unknown): value is string | number {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
}

/** Read the canonical id for a GeoJSON feature or its position when no id is supplied. */
export function geoJSONFeatureId(
  feature: { id?: unknown; properties?: unknown },
  idField: string,
  index: number,
): string | number {
  if (isFeatureId(feature.id)) return feature.id;
  const propertyId = isRecord(feature.properties) ? feature.properties[idField] : undefined;
  return isFeatureId(propertyId) ? propertyId : String(index);
}

/** Area of one ring taken alone as a polygon's exterior, in steradians. */
function ringArea(ring: Position[]): number {
  return geoArea({ type: 'Polygon', coordinates: [ring] } satisfies Polygon);
}

/**
 * Reverse the rings of one polygon that are wound the wrong way for d3-geo.
 *
 * An exterior alone over a hemisphere is wrong-way only when the whole polygon is
 * too: a polar cap is stored as a ring around the pole with the coastline as its
 * hole, and that polygon is already right. A hole is wrong-way when it alone is
 * under a hemisphere. A ring collapsed to a point has no direction and is left.
 */
function rewindPolygon(rings: Position[][]): Position[][] {
  const [exterior] = rings;
  if (!exterior) return rings;
  const exteriorInverted = ringArea(exterior) > HEMISPHERE_AREA;
  if (
    exteriorInverted &&
    geoArea({ type: 'Polygon', coordinates: rings } satisfies Polygon) <= HEMISPHERE_AREA
  )
    return rings;
  const repaired = rings.map((ring, index) => {
    if (index === 0) return exteriorInverted ? [...ring].reverse() : ring;
    const area = ringArea(ring);
    return area > DEGENERATE_RING_AREA && area < HEMISPHERE_AREA ? [...ring].reverse() : ring;
  });
  return repaired.some((ring, i) => ring !== rings[i]) ? repaired : rings;
}

function rewindGeometry(geometry: Geometry | null): Geometry | null {
  if (!geometry) return geometry;
  switch (geometry.type) {
    case 'Polygon': {
      const coordinates = rewindPolygon(geometry.coordinates);
      return coordinates === geometry.coordinates ? geometry : { ...geometry, coordinates };
    }
    case 'MultiPolygon': {
      const coordinates = geometry.coordinates.map(rewindPolygon);
      return coordinates.some((polygon, i) => polygon !== geometry.coordinates[i])
        ? { ...geometry, coordinates }
        : geometry;
    }
    case 'GeometryCollection': {
      const geometries = geometry.geometries.map((member) => rewindGeometry(member) ?? member);
      return geometries.some((member, i) => member !== geometry.geometries[i])
        ? { ...geometry, geometries }
        : geometry;
    }
    default:
      return geometry;
  }
}

function repairFeature(
  feature: Feature<Geometry | null>,
  id: string | number,
  rewound: ResolvedMapTopology['rewound'],
): Feature<Geometry | null> {
  const geometry = rewindGeometry(feature.geometry);
  if (geometry === feature.geometry) return feature;
  rewound.push(id);
  return { ...feature, geometry };
}

function convertGeoJSON(
  source: GeoJSONSource,
  idField: string,
  rewound: ResolvedMapTopology['rewound'] | undefined,
): Topology {
  const features =
    source.type === 'FeatureCollection'
      ? source.features
      : source.type === 'Feature'
        ? [source]
        : [{ type: 'Feature', geometry: source, properties: {} } satisfies Feature];
  const collection: FeatureCollection<Geometry | null> = {
    type: 'FeatureCollection',
    features: features.map((feature, index) => {
      const id = geoJSONFeatureId(feature, idField, index);
      const repaired = rewound ? repairFeature(feature, id, rewound) : feature;
      return { ...repaired, id };
    }),
  };
  const topology = buildTopology({ features: collection });
  return source.bbox ? { ...topology, bbox: source.bbox } : topology;
}

function restoreTopologyMetadata(
  original: GeometryObject<GeoJsonProperties>,
  rebuilt: GeometryObject<GeoJsonProperties>,
): GeometryObject<GeoJsonProperties> {
  if (original.type === null || rebuilt.type === null) return original;
  const shape = { ...original, ...rebuilt };
  if (original.type === 'GeometryCollection' && rebuilt.type === 'GeometryCollection') {
    return {
      ...shape,
      type: 'GeometryCollection',
      geometries: rebuilt.geometries.map((geometry, i) =>
        restoreTopologyMetadata(original.geometries[i], geometry),
      ),
    };
  }
  return shape;
}

type TopologyGeometry = GeometryObject<GeoJsonProperties>;

/** The `idField` property of a geometry without an id, when it holds a valid id. */
function propertyId(geometry: TopologyGeometry, idField: string): string | number | undefined {
  if (isFeatureId(geometry.id)) return undefined;
  const value = isRecord(geometry.properties) ? geometry.properties[idField] : undefined;
  return isFeatureId(value) ? value : undefined;
}

/**
 * Give a geometry without an id the id its `idField` property holds, recursing into
 * nested collections. Unlike GeoJSON there is no positional fallback: authored
 * topologies (us-atlas `nation`) carry id-less objects that must stay as they are.
 * Returns the same geometry when nothing changed, and never mutates its input.
 */
function withGeometryId(geometry: TopologyGeometry, idField: string): TopologyGeometry {
  const id = propertyId(geometry, idField);
  const withId = id === undefined ? geometry : { ...geometry, id };
  if (geometry.type !== 'GeometryCollection') return withId;
  const members = assignMemberIds(geometry.geometries, idField);
  if (members === geometry.geometries) return withId;
  return { ...geometry, ...(id === undefined ? {} : { id }), geometries: members };
}

function assignMemberIds(geometries: TopologyGeometry[], idField: string): TopologyGeometry[] {
  const assigned = geometries.map((member) => withGeometryId(member, idField));
  return assigned.some((member, i) => member !== geometries[i]) ? assigned : geometries;
}

/** A top-level collection is a container, not a feature, so only its members take ids. */
function identifyObject(object: TopologyGeometry, idField: string): TopologyGeometry {
  if (object.type !== 'GeometryCollection') return withGeometryId(object, idField);
  const geometries = assignMemberIds(object.geometries, idField);
  return geometries === object.geometries ? object : { ...object, geometries };
}

/**
 * Give TopoJSON geometries without an id the id `geo.idField` names, so decoded
 * features join and match their borders. Returns the input when every geometry
 * already has an id; otherwise a copy, leaving the cached source intact.
 */
function assignTopologyIds(topology: Topology, idField: string): Topology {
  const entries = Object.entries(topology.objects);
  const identified = entries.map(
    ([key, object]) => [key, identifyObject(object, idField)] as const,
  );
  if (identified.every(([, object], i) => object === entries[i][1])) return topology;
  return { ...topology, objects: Object.fromEntries(identified) };
}

function repairTopology(
  source: Topology,
  idField: string,
  rewound: ResolvedMapTopology['rewound'],
): Topology {
  const objects = Object.entries(source.objects);
  const inputs = objects.map(([, object]) => {
    const decoded = topoFeature(source, object);
    const repair = (feature: Feature, index: number) =>
      repairFeature(feature, geoJSONFeatureId(feature, idField, index), rewound);
    return decoded.type === 'FeatureCollection'
      ? { ...decoded, features: decoded.features.map(repair) }
      : repair(decoded, 0);
  });
  if (!rewound.length) return source;
  // Numeric input keys let the converter handle any authored object name.
  const rebuilt = buildTopology(Object.fromEntries(inputs.map((input, index) => [index, input])));
  return {
    ...rebuilt,
    ...(source.bbox ? { bbox: source.bbox } : {}),
    objects: Object.fromEntries(
      objects.map(([key, original], index) => [
        key,
        restoreTopologyMetadata(original, rebuilt.objects[index]),
      ]),
    ),
  };
}

function resolveSource(
  source: BoundarySource,
  idField: string,
  rewind: boolean,
): ResolvedMapTopology {
  const rewound: ResolvedMapTopology['rewound'] = [];
  const repair = rewind && resolveDefaultProjection(source) !== 'identity';
  try {
    let topology: Topology;
    if (source.type === 'Topology') {
      const identified = assignTopologyIds(source, idField);
      topology = repair ? repairTopology(identified, idField, rewound) : identified;
    } else {
      topology = convertGeoJSON(source, idField, repair ? rewound : undefined);
    }
    return { topology, rewound };
  } catch (cause) {
    throw new Error('Map spec error: geo.features contains geometry that could not be converted.', {
      cause,
    });
  }
}

/**
 * Resolve boundaries into a topology, reusing the result for the same source and options.
 * @throws Error when the boundary source is invalid, conversion fails, or rewind is not boolean.
 */
export function resolveMapTopology(
  features: unknown,
  options: MapTopologyOptions = {},
): ResolvedMapTopology {
  if (!isRecord(options) || (options.rewind !== undefined && typeof options.rewind !== 'boolean'))
    throw new Error('Map spec error: geo.features conversion requires a boolean rewind option.');

  const idField = typeof options.idField === 'string' ? options.idField : 'id';
  const rewind = options.rewind !== false;
  const key = `${rewind ? '+' : '-'}${idField}`;
  if (isRecord(features)) {
    // A cache entry is only created for an already validated boundary source.
    const cached = topologyCache?.get(features)?.get(key);
    if (cached) return cached;
  }
  if (!isMapBoundarySource(features)) {
    throw new Error(
      'Map spec error: geo.features must be a valid TopoJSON Topology with at least one object or a GeoJSON FeatureCollection, Feature, or geometry.',
    );
  }

  const resolved = resolveSource(features, idField, rewind);
  topologyCache ??= new WeakMap();
  const variants = topologyCache.get(features);
  if (variants) variants.set(key, resolved);
  else topologyCache.set(features, new Map([[key, resolved]]));
  return resolved;
}

/**
 * Convert map boundaries to the topology the engine draws: GeoJSON becomes a topology
 * whose shared borders are single arcs, and wrong-way rings are reversed. Pass the
 * result as `geo.features` to convert once for many renders.
 *
 * @throws Error when the boundary source is invalid, conversion fails, or rewind is not boolean.
 */
export function toMapTopology(features: unknown, options: MapTopologyOptions = {}): Topology {
  return resolveMapTopology(features, options).topology;
}

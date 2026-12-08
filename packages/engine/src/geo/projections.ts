import type { GeoMapProjection, GeoMapProjectionSpec } from '@opendata-ai/openchart-core';
import type { GeoIdentityTransform, GeoPermissibleObjects, GeoProjection } from 'd3-geo';
import {
  geoAlbersUsa,
  geoAzimuthalEqualArea,
  geoBounds,
  geoConicConformal,
  geoConicEqualArea,
  geoEqualEarth,
  geoIdentity,
  geoMercator,
  geoNaturalEarth1,
} from 'd3-geo';

// Mercator inflates polar regions toward infinity. Fitting against features
// entirely below this latitude (Antarctica) wastes most of the map area on
// empty ocean. Exclude them from the fit; they still render if in view.
const MERCATOR_FIT_MIN_LAT = -60;
const ALBERS_USA_BOUNDS = { west: -180.5, south: 17.5, east: -64.5, north: 72 };
const NATURAL_EARTH_PRECISION = 0.25;

const PROJECTION_FACTORIES = {
  albersUsa: geoAlbersUsa,
  mercator: geoMercator,
  equalEarth: geoEqualEarth,
  identity: geoIdentity,
  conicEqualArea: geoConicEqualArea,
  conicConformal: geoConicConformal,
  azimuthalEqualArea: geoAzimuthalEqualArea,
  // d3 measures fit bounds at scale 150, so the default tolerance can miss curved edges.
  naturalEarth1: () => geoNaturalEarth1().precision(NATURAL_EARTH_PRECISION),
} satisfies Record<GeoMapProjection, () => GeoProjection | GeoIdentityTransform>;

/**
 * The supported projection names. A literal, not `Object.keys(PROJECTION_FACTORIES)`:
 * validation imports this, and a top-level read of the registry would keep every d3
 * projection in bundles that draw no map.
 */
export const PROJECTION_NAMES: readonly string[] = [
  'albersUsa',
  'mercator',
  'equalEarth',
  'identity',
  'conicEqualArea',
  'conicConformal',
  'azimuthalEqualArea',
  'naturalEarth1',
] satisfies GeoMapProjection[];

/** The projection name of a spec value, whichever form it takes. */
export function projectionName(spec: GeoMapProjectionSpec): GeoMapProjection {
  return typeof spec === 'string' ? spec : spec.type;
}

/** Projection parameters in the form d3-geo takes them. */
export interface ProjectionParams {
  rotate?: [number, number, number];
  parallels?: [number, number];
  center?: [number, number];
}

/**
 * The parameters a projection is built with: the authored ones, plus the ones
 * derived from the bounds of the geometry it will be fitted to.
 */
export function resolveProjectionParams(
  spec: GeoMapProjectionSpec,
  geojson: GeoPermissibleObjects,
): ProjectionParams {
  const type = projectionName(spec);
  if (type === 'identity' || type === 'albersUsa') return {};

  const params: ProjectionParams = {};
  if (typeof spec === 'object') {
    if (spec.rotate) params.rotate = [spec.rotate[0], spec.rotate[1], spec.rotate[2] ?? 0];
    if (spec.parallels) params.parallels = spec.parallels;
    if (spec.center) params.center = spec.center;
  }

  const conic = type === 'conicEqualArea' || type === 'conicConformal';
  const azimuthal = type === 'azimuthalEqualArea';
  const deriveRotation = (conic || azimuthal) && !params.rotate;
  const deriveParallels = conic && !params.parallels;
  if (!deriveRotation && !deriveParallels) return params;

  const [[west, south], [east, north]] = geoBounds(geojson);
  if (![west, south, east, north].every(Number.isFinite)) return params;

  if (deriveRotation) {
    const midpoint = (west + (east < west ? east + 360 : east)) / 2;
    const longitude = ((((midpoint + 180) % 360) + 360) % 360) - 180;
    const latitudeRotation = azimuthal ? -(south + north) / 2 : 0;
    params.rotate = [-longitude, latitudeRotation, 0];
  }
  if (deriveParallels) {
    const span = north - south;
    params.parallels = [south + span / 6, south + (5 * span) / 6];
  }
  return params;
}

function configureProjection(spec: GeoMapProjectionSpec, geojson: GeoPermissibleObjects) {
  const type = projectionName(spec);
  if (type === 'identity' || type === 'albersUsa') return PROJECTION_FACTORIES[type]();

  const { rotate, parallels, center } = resolveProjectionParams(spec, geojson);
  let projection: GeoProjection;
  if (type === 'conicEqualArea' || type === 'conicConformal') {
    const conic = PROJECTION_FACTORIES[type]();
    if (parallels) conic.parallels(parallels);
    projection = conic;
  } else {
    projection = PROJECTION_FACTORIES[type]();
  }
  if (rotate) projection.rotate(rotate);
  if (center) projection.center(center);
  return projection;
}

/** Build a projection from a spec value and fit it to the geometry inside the frame. */
export function createProjection(
  spec: GeoMapProjectionSpec,
  width: number,
  height: number,
  geojson: GeoPermissibleObjects,
  inset = 0,
): GeoProjection | GeoIdentityTransform {
  const projection = configureProjection(spec, geojson);
  const fitGeometry = projectionName(spec) === 'mercator' ? excludePolarFeatures(geojson) : geojson;
  if (inset > 0) {
    projection.fitExtent(
      [
        [inset, inset],
        [width - inset, height - inset],
      ],
      fitGeometry,
    );
  } else {
    projection.fitSize([width, height], fitGeometry);
  }
  return projection;
}

function excludePolarFeatures(geojson: GeoPermissibleObjects): GeoPermissibleObjects {
  // GeoPermissibleObjects doesn't include FeatureCollection in its type union,
  // but topojson.feature() returns one at runtime. Work with the runtime shape.
  const obj = geojson as unknown as Record<string, unknown>;
  if (obj.type !== 'FeatureCollection' || !Array.isArray(obj.features)) return geojson;

  const features = obj.features as Array<Record<string, unknown>>;
  const filtered = features.filter((f) => {
    try {
      const b = geoBounds(f as unknown as GeoPermissibleObjects);
      return b[1][1] > MERCATOR_FIT_MIN_LAT;
    } catch {
      return true;
    }
  });
  if (filtered.length === 0) return geojson;
  return { type: 'FeatureCollection', features: filtered } as unknown as GeoPermissibleObjects;
}

/**
 * Infer a projection from the topology when the spec does not name one.
 *
 * - Pre-projected coordinates (a bbox outside the lon/lat ranges, as shipped by
 *   us-atlas) can only be drawn 1:1, so they get `identity`.
 * - A near-global longitude span (world-atlas) gets the equal-area `equalEarth`.
 * - Bounds within the U.S. extent, or missing bounds, get `albersUsa`.
 * - Other regional maps get `conicEqualArea`.
 */
export function resolveDefaultProjection(topology: unknown): GeoMapProjection {
  const bbox = topologyBBox(topology);
  if (!bbox) return 'albersUsa';
  const [minX, minY, maxX, maxY] = bbox;
  const preProjected = minX < -180.5 || maxX > 180.5 || minY < -90.5 || maxY > 90.5;
  if (preProjected) return 'identity';
  if (maxX - minX > 200) return 'equalEarth';
  const { west, south, east, north } = ALBERS_USA_BOUNDS;
  return minX >= west && minY >= south && maxX <= east && maxY <= north
    ? 'albersUsa'
    : 'conicEqualArea';
}

/**
 * Bounding box of a TopoJSON topology as [minX, minY, maxX, maxY].
 *
 * Prefers the topology's own `bbox`. Without one, walks the arcs: a quantized
 * topology stores integer deltas that need a running sum plus the transform,
 * an unquantized one stores absolute coordinates.
 */
function topologyBBox(topology: unknown): [number, number, number, number] | null {
  if (!topology || typeof topology !== 'object') return null;
  const topo = topology as {
    bbox?: number[];
    transform?: { scale: [number, number]; translate: [number, number] };
    arcs?: number[][][];
  };
  if (Array.isArray(topo.bbox) && topo.bbox.length >= 4) {
    const box = topo.bbox.slice(0, 4);
    if (box.every((n) => Number.isFinite(n))) {
      return [box[0], box[1], box[2], box[3]];
    }
  }
  if (!Array.isArray(topo.arcs) || topo.arcs.length === 0) return null;

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const quantized = !!topo.transform;
  for (const arc of topo.arcs) {
    let x = 0;
    let y = 0;
    for (const point of arc) {
      if (!Array.isArray(point) || point.length < 2) continue;
      if (quantized) {
        x += point[0];
        y += point[1];
      } else {
        x = point[0];
        y = point[1];
      }
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  if (topo.transform) {
    const { scale, translate } = topo.transform;
    return [
      minX * scale[0] + translate[0],
      minY * scale[1] + translate[1],
      maxX * scale[0] + translate[0],
      maxY * scale[1] + translate[1],
    ];
  }
  return [minX, minY, maxX, maxY];
}

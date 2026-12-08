import type { BBox, Feature, FeatureCollection, Geometry, Polygon } from 'geojson';
import { quantize } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { boxRing, type RegionBox, regionTopology } from './region-topologies';

export function boxFeature(box: RegionBox, reverse = false): Feature<Polygon> {
  const ring = boxRing(box);
  return {
    type: 'Feature',
    id: box.id,
    properties: { name: box.name },
    geometry: { type: 'Polygon', coordinates: [reverse ? ring.reverse() : ring] },
  };
}

export function collection<G extends Geometry | null>(
  ...features: Feature<G>[]
): FeatureCollection<G> {
  return { type: 'FeatureCollection', features };
}

export function hasPolygonObjects(
  object: Topology['objects'][string],
): object is GeometryCollection {
  return (
    object?.type === 'GeometryCollection' &&
    object.properties !== null &&
    object.geometries.every(
      (geometry) => geometry.type === 'Polygon' && geometry.properties !== null,
    )
  );
}

export function quantizedReversedBox(box: RegionBox, precision: number) {
  const bbox: BBox = [box.west, box.south, box.east, box.north];
  const topology = { ...regionTopology([box]), bbox };
  topology.arcs[0].reverse();
  return quantize(topology, precision);
}

export const STATES: RegionBox[] = [
  { id: 'CO', name: 'Colorado', west: -109.0625, south: 37, east: -102.03125, north: 41 },
  { id: 'KS', name: 'Kansas', west: -102.03125, south: 37, east: -94.625, north: 41 },
  { id: 'MO', name: 'Missouri', west: -94.625, south: 37, east: -89.125, north: 41 },
];

export const PREPROJECTED: RegionBox = {
  id: 'planar',
  name: 'Preprojected',
  west: 210,
  south: 30,
  east: 220,
  north: 40,
};

export function nonRegionFeatures(): Feature<Geometry | null>[] {
  return [
    { type: 'Feature', id: 'null', properties: { name: 'No geometry' }, geometry: null },
    {
      type: 'Feature',
      id: 'point',
      properties: {},
      geometry: { type: 'Point', coordinates: [-105, 39] },
    },
    {
      type: 'Feature',
      id: 'line',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: [
          [-105, 39],
          [-104, 40],
        ],
      },
    },
  ];
}

export const INVALID_BOUNDARIES: Array<[string, unknown]> = [
  ['a number', 5],
  ['a string', 'x'],
  ['null', null],
  ['an array', []],
  ['an unknown discriminator', { type: 'Banana' }],
  ['a collection missing its features', { type: 'FeatureCollection' }],
  ['a collection with non-array features', { type: 'FeatureCollection', features: {} }],
  ['a feature missing its geometry', { type: 'Feature', properties: {} }],
  ['a feature with an unsupported geometry', { type: 'Feature', geometry: { type: 'Banana' } }],
  ['a topology missing its objects', { type: 'Topology' }],
  ['a topology with no objects', { type: 'Topology', objects: {}, arcs: [] }],
];

import { geoArea } from 'd3-geo';
import type { Feature, Geometry } from 'geojson';
import { feature, mesh } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { toMapTopology } from '../../index';
import { resolveMapTopology } from '../feature-source';
import {
  boxFeature,
  collection,
  hasPolygonObjects,
  INVALID_BOUNDARIES,
  nonRegionFeatures,
  PREPROJECTED,
  quantizedReversedBox,
  STATES,
} from './fixtures/geojson-regions';
import {
  boxPolygon,
  boxRing,
  EUROPE_TOPO,
  FRANCE,
  GERMANY,
  regionTopology,
} from './fixtures/region-topologies';

function decodedFeatures(topology: Topology, key = 'features') {
  const decoded = feature(topology, topology.objects[key]);
  return decoded.type === 'FeatureCollection' ? decoded.features : [decoded];
}

describe('map boundary sources', () => {
  it('returns a correctly wound Topology unchanged', () => {
    const { topology, rewound } = resolveMapTopology(EUROPE_TOPO);
    expect(topology).toBe(EUROPE_TOPO);
    expect(rewound).toEqual([]);
  });

  it('decodes the original ids, properties, and full-precision coordinates from a FeatureCollection', () => {
    const source = collection(boxFeature(STATES[0]), boxFeature(STATES[2]));
    const { topology, rewound } = resolveMapTopology(source);
    expect(Object.keys(topology.objects)).toEqual(['features']);
    expect(decodedFeatures(topology)).toEqual(source.features);
    expect(rewound).toEqual([]);
  });

  it('accepts a single Feature and retains its metadata', () => {
    const source = boxFeature(FRANCE);
    expect(decodedFeatures(toMapTopology(source))).toEqual([source]);
  });

  it('accepts a bare Polygon', () => {
    const source = boxPolygon(FRANCE);
    expect(decodedFeatures(toMapTopology(source)).map(({ geometry }) => geometry)).toEqual([
      source,
    ]);
  });

  it('puts a shared edge only in the interior mesh', () => {
    const topology = toMapTopology(collection(boxFeature(STATES[0]), boxFeature(STATES[1])));
    const object = topology.objects.features;
    if (!hasPolygonObjects(object)) throw new Error('Expected a collection of polygon objects');
    const interior = mesh(topology, object, (a, b) => a !== b);
    const outline = mesh(topology, object, (a, b) => a === b);
    const seam = [
      [-102.03125, 37],
      [-102.03125, 41],
    ];
    expect(interior.coordinates.map((line) => [...line].sort())).toEqual([seam]);

    const perimeter = [
      [-109.0625, 37],
      [-109.0625, 41],
      [-102.03125, 41],
      [-94.625, 41],
      [-94.625, 37],
      [-102.03125, 37],
      [-109.0625, 37],
    ];
    const segments = (line: number[][]) =>
      line.slice(1).map((point, i) => JSON.stringify([line[i], point].sort()));
    expect(outline.coordinates.flatMap(segments).sort()).toEqual(segments(perimeter).sort());
  });

  it('reverses a counterclockwise exterior and reports its id', () => {
    const source = boxFeature(FRANCE, true);
    expect(geoArea(source)).toBeGreaterThan(2 * Math.PI);

    const { topology, rewound } = resolveMapTopology(source);
    const repaired = decodedFeatures(topology);
    expect(repaired).toEqual([boxFeature(FRANCE)]);
    expect(geoArea(repaired[0])).toBeLessThan(2 * Math.PI);
    expect(rewound).toEqual(['FR']);
  });

  it('subtracts the hole area when only the hole is wound incorrectly', () => {
    const outer = boxPolygon(FRANCE);
    const hole = boxPolygon({ west: -2, south: 44, east: 4, north: 48 });
    const source = boxFeature(FRANCE);
    source.geometry.coordinates.push(hole.coordinates[0]);

    const { topology, rewound } = resolveMapTopology(source);
    expect(geoArea(decodedFeatures(topology)[0])).toBeCloseTo(geoArea(outer) - geoArea(hole), 10);
    expect(rewound).toEqual(['FR']);
  });

  it('leaves exterior and hole winding as given with rewind disabled', () => {
    const source = boxFeature(FRANCE, true);
    source.geometry.coordinates.push(boxRing({ west: -2, south: 44, east: 4, north: 48 }));
    const { topology, rewound } = resolveMapTopology(source, { rewind: false });
    expect(decodedFeatures(topology)).toEqual([source]);
    expect(rewound).toEqual([]);
  });

  it('rebuilds a wrong-way Topology while preserving ids and properties', () => {
    const source = regionTopology([FRANCE, GERMANY]);
    source.arcs[0].reverse();

    const { topology, rewound } = resolveMapTopology(source);
    expect(topology).not.toBe(source);
    expect(decodedFeatures(topology, 'regions')).toEqual([boxFeature(FRANCE), boxFeature(GERMANY)]);
    expect(rewound).toEqual(['FR']);
  });

  it('repairs a quantized geographic Topology using decoded coordinates', () => {
    const { topology, rewound } = resolveMapTopology(quantizedReversedBox(FRANCE, 1000));
    expect(decodedFeatures(topology, 'regions')).toEqual([boxFeature(FRANCE)]);
    expect(rewound).toEqual(['FR']);
  });

  it('keeps a preprojected GeoJSON ring even if spherical area suggests reversal', () => {
    const source = boxFeature(PREPROJECTED, true);
    expect(geoArea(source)).toBeGreaterThan(2 * Math.PI);

    const { topology, rewound } = resolveMapTopology(source);
    expect(decodedFeatures(topology)).toEqual([source]);
    expect(rewound).toEqual([]);
  });

  it('keeps an already-quantized preprojected Topology unchanged', () => {
    const planar = quantizedReversedBox(PREPROJECTED, 10);
    const { topology, rewound } = resolveMapTopology(planar);
    expect(topology).toBe(planar);
    expect(rewound).toEqual([]);
  });

  it('chooses top-level ids, then string or numeric property ids, then string positions', () => {
    const geometry = boxPolygon(FRANCE);
    const source = collection(
      { type: 'Feature', geometry, id: 0, properties: { code: 'ignored' } },
      { type: 'Feature', geometry, properties: { code: 0 } },
      { type: 'Feature', geometry, properties: { code: 'district' } },
      { type: 'Feature', geometry, properties: { code: false } },
      { type: 'Feature', geometry, properties: null },
    );

    const topology = toMapTopology(source, { idField: 'code' });
    expect(decodedFeatures(topology).map(({ id }) => id)).toEqual([0, 0, 'district', '3', '4']);
  });

  it('uses the id property by default when a Feature has no top-level id', () => {
    const source = {
      type: 'Feature',
      geometry: boxPolygon(FRANCE),
      properties: { id: 'property-id' },
    };
    expect(decodedFeatures(toMapTopology(source))).toEqual([{ ...source, id: 'property-id' }]);
  });

  it('reuses the same conversion through both entry points when the source and options match', () => {
    const source = collection(boxFeature(FRANCE, true));
    const { topology } = resolveMapTopology(source, { idField: 'code', rewind: true });
    expect(toMapTopology(source, { idField: 'code', rewind: true })).toBe(topology);
    expect(resolveMapTopology(source, { idField: 'code', rewind: true }).topology).toBe(topology);
  });

  it('keeps conversions for different id fields and rewind settings separate', () => {
    const geometry = boxFeature(FRANCE, true).geometry;
    const source = { type: 'Feature', geometry, properties: { code: 'FR', fips: 250 } };
    const byCode = toMapTopology(source, { idField: 'code' });
    const byFips = toMapTopology(source, { idField: 'fips' });
    const unrepaired = toMapTopology(source, { idField: 'code', rewind: false });

    expect(byFips).not.toBe(byCode);
    expect(unrepaired).not.toBe(byCode);
    expect(decodedFeatures(byCode)).toEqual([
      { ...source, id: 'FR', geometry: boxPolygon(FRANCE) },
    ]);
    expect(decodedFeatures(byFips)).toEqual([{ ...source, id: 250, geometry: boxPolygon(FRANCE) }]);
    expect(decodedFeatures(unrepaired)).toEqual([{ ...source, id: 'FR' }]);
  });

  it('does not mutate source rings, properties, or feature order during repair', () => {
    const geojson = collection(boxFeature(FRANCE, true), boxFeature(GERMANY));
    geojson.features[0].geometry.coordinates.push(
      boxRing({ west: -2, south: 44, east: 4, north: 48 }),
    );
    const topology = regionTopology([FRANCE, GERMANY]);
    topology.arcs[0].reverse();
    const before = structuredClone({ geojson, topology });

    expect(resolveMapTopology(geojson).rewound).toEqual(['FR']);
    expect(resolveMapTopology(topology).rewound).toEqual(['FR']);
    expect({ geojson, topology }).toEqual(before);
  });

  it('repairs each MultiPolygon member within a GeometryCollection and reports the feature once', () => {
    const correct = [boxPolygon(FRANCE).coordinates, boxPolygon(GERMANY).coordinates];
    const reversed = correct.map((polygon) => polygon.map((ring) => [...ring].reverse()));
    const source: Feature = {
      type: 'Feature',
      id: 'multipart',
      properties: {},
      geometry: {
        type: 'GeometryCollection',
        geometries: [
          { type: 'MultiPolygon', coordinates: reversed },
          { type: 'Point', coordinates: [2, 45] },
        ],
      },
    };

    const { topology, rewound } = resolveMapTopology(source);
    expect(decodedFeatures(topology)).toEqual([
      {
        ...source,
        geometry: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'MultiPolygon', coordinates: correct },
            { type: 'Point', coordinates: [2, 45] },
          ],
        },
      },
    ]);
    expect(rewound).toEqual(['multipart']);
  });

  it('keeps null geometry, Point and LineString features in the decoded collection', () => {
    const source = collection(...nonRegionFeatures());
    const { topology, rewound } = resolveMapTopology(source);
    expect(decodedFeatures(topology)).toEqual(source.features);
    expect(rewound).toEqual([]);
  });

  const bareGeometries: Geometry[] = [
    { type: 'MultiPolygon', coordinates: [boxPolygon(FRANCE).coordinates] },
    { type: 'Point', coordinates: [2, 45] },
    {
      type: 'MultiPoint',
      coordinates: [
        [2, 45],
        [3, 46],
      ],
    },
    {
      type: 'LineString',
      coordinates: [
        [2, 45],
        [3, 46],
      ],
    },
    {
      type: 'MultiLineString',
      coordinates: [
        [
          [2, 45],
          [3, 46],
        ],
      ],
    },
  ];
  it.each(bareGeometries)('accepts a bare $type', (geometry) => {
    expect(decodedFeatures(toMapTopology(geometry)).map((item) => item.geometry)).toEqual([
      geometry,
    ]);
  });

  it('accepts a bare GeometryCollection with multiple polygon members', () => {
    const source: Geometry = {
      type: 'GeometryCollection',
      geometries: [boxPolygon(FRANCE), boxPolygon(GERMANY)],
    };
    const result = toMapTopology(source);
    expect(geoArea(feature(result, result.objects.features))).toBeCloseTo(geoArea(source), 10);
  });

  it('accepts an empty FeatureCollection', () => {
    const { topology, rewound } = resolveMapTopology(collection());
    expect(decodedFeatures(topology)).toEqual([]);
    expect(rewound).toEqual([]);
  });

  it.each(INVALID_BOUNDARIES)('rejects %s from each conversion entry point', (_name, source) => {
    const message = /^Map spec error: geo\.features/;
    expect(() => resolveMapTopology(source)).toThrowError(message);
    expect(() => toMapTopology(source)).toThrowError(message);
  });
});

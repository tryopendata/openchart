import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { geoArea } from 'd3-geo';
import type { Feature, Geometry } from 'geojson';
import { feature, mesh, feature as topoFeature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import usStates from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import worldCountries from 'world-atlas/countries-110m.json';
import { compileGeoMap } from '../../compile';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { resolveMapTopology, toMapTopology } from '../feature-source';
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

function mapSpec(features: unknown): GeoMapSpec {
  return {
    type: 'map',
    geo: { features },
    data: [{ id: 'FR', value: 1 }],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
  };
}

function validationErrors(spec: GeoMapSpec) {
  const errors: ValidationError[] = [];
  validateGeoMapSpec({ ...spec }, errors);
  return errors.map(({ path, code }) => ({ path, code }));
}

describe('map boundary regressions', () => {
  it.each([
    ['FeatureCollection with non-array features', { type: 'FeatureCollection', features: 5 }],
    [
      'FeatureCollection with a coordinate-less Point',
      { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point' } }] },
    ],
    [
      'Topology whose object is a bare Polygon',
      { type: 'Topology', objects: { region: { type: 'Polygon', arcs: [[0]] } }, arcs: [] },
    ],
  ])('rejects a malformed %s at the boundary', (_, source) => {
    expect(validationErrors(mapSpec(source))).toEqual([
      { path: '/geo/features', code: 'INVALID_TYPE' },
    ]);
    for (const convert of [resolveMapTopology, toMapTopology]) {
      expect(() => convert(source)).toThrow(/^Map spec error: geo\.features/);
    }
  });

  it('rejects a non-boolean rewind option in both conversion functions', () => {
    for (const convert of [resolveMapTopology, toMapTopology]) {
      expect(() =>
        Reflect.apply(convert, undefined, [boxFeature(FRANCE), { rewind: 'yes' }]),
      ).toThrow(/^Map spec error: geo\.features.*rewind/);
    }
  });

  it('keeps the authored 3D bbox as the basis for source-space callouts and view projection', () => {
    const spec = mapSpec({ ...boxFeature(FRANCE), bbox: [-200, 40, 0, 10, 55, 500] });
    spec.geo.sourcePlane = 'local';
    spec.callouts = [
      {
        id: 'town',
        anchor: { kind: 'coordinate', space: 'source', x: 2, y: 47 },
        text: 'Town',
      },
    ];

    expect(validationErrors(spec)).toEqual([]);
    const layout = compileGeoMap(spec, { width: 600, height: 400 });
    expect(
      layout.views?.map(({ projectionContext, features }) => ({
        projection: projectionContext.projection,
        features: features.map(({ id, path }) => ({ id, path })),
      })),
    ).toEqual([
      { projection: 'identity', features: [{ id: 'FR', path: expect.stringMatching(/^M.+Z$/) }] },
    ]);
  });

  it('validates GeoJSON feature label identities using the same fallback as the compiler', () => {
    const first = boxFeature(FRANCE);
    const second = {
      type: 'Feature',
      geometry: first.geometry,
      properties: { code: 'FR' },
    } as const;
    const spec = mapSpec(collection(first, second));
    spec.geo.idField = 'code';
    spec.callouts = [{ id: 'place', anchor: { kind: 'feature', id: 'FR' }, text: 'Place' }];

    expect(validationErrors(spec)).toEqual([{ path: '/geo/features/1', code: 'INVALID_VALUE' }]);
  });

  it('uses the position as a bare geometry id when it has a foreign id member', () => {
    const spec = mapSpec({ ...boxFeature(FRANCE).geometry, id: '' });
    spec.callouts = [{ id: 'place', anchor: { kind: 'feature', id: '0' }, text: 'Place' }];

    expect(validationErrors(spec)).toEqual([]);
    const { features } = compileGeoMap(spec, { width: 600, height: 400 });
    expect(features.map(({ id, path }) => ({ id, path }))).toEqual([
      { id: '0', path: expect.stringMatching(/^M.+Z$/) },
    ]);
  });

  it('reports winding repair in dev mode when the viewport has no room for marks', () => {
    const warnings: string[] = [];
    const { features, warnings: diagnostics } = compileGeoMap(mapSpec(boxFeature(FRANCE, true)), {
      width: 0,
      height: 0,
      dev: true,
      onWarn: (message) => warnings.push(message),
    });

    expect(features).toEqual([]);
    expect(diagnostics).toEqual([
      expect.objectContaining({
        code: 'WINDING_REPAIRED',
        message: expect.stringMatching(/1.*FR/),
      }),
    ]);
    expect(warnings).toContain(diagnostics[0].message);
  });
});

describe('winding repair on real boundary files', () => {
  // A polar cap the way atlases store it: a ring around the pole, with the coastline as its hole.
  const aroundPole = [180, 90, 0, -90, -180].map((lon) => [lon, -89.9]);
  const coastline = [-180, -90, 0, 90, 180].map((lon) => [lon, -70]);
  const polarCap = {
    type: 'Feature' as const,
    id: 'AQ',
    properties: {},
    geometry: { type: 'Polygon' as const, coordinates: [aroundPole, coastline] },
  };

  it('leaves a polar cap stored as a pole ring with a coastline hole as it is', () => {
    expect(geoArea(polarCap)).toBeLessThan(2 * Math.PI);
    const { topology, rewound } = resolveMapTopology(collection(polarCap));
    expect(rewound).toEqual([]);
    const decoded = topoFeature(topology, topology.objects.features);
    expect(geoArea(decoded)).toBeCloseTo(geoArea(polarCap), 9);
  });

  it('leaves a hole that has collapsed to a point alone', () => {
    const france = boxFeature(FRANCE);
    const point = [2, 47];
    const withCollapsedHole = {
      ...france,
      geometry: {
        ...france.geometry,
        coordinates: [...france.geometry.coordinates, [point, point, point, point]],
      },
    };
    expect(resolveMapTopology(collection(withCollapsedHole)).rewound).toEqual([]);
  });

  it.each([
    ['us-atlas states', usStates],
    ['world-atlas countries', worldCountries],
  ])('returns the %s topology unchanged with nothing repaired', (_name, atlas) => {
    const resolved = resolveMapTopology(atlas);
    expect(resolved.rewound).toEqual([]);
    expect(resolved.topology).toBe(atlas);
  });

  it('joins a row to a feature that has no geometry instead of reporting its key unmatched', () => {
    const topology = {
      type: 'Topology',
      objects: {
        regions: {
          type: 'GeometryCollection',
          geometries: [
            { type: null, id: 'A' },
            { type: 'Polygon', id: 'B', arcs: [[0]] },
          ],
        },
      },
      arcs: [
        [
          [0, 45],
          [0, 50],
          [5, 50],
          [5, 45],
          [0, 45],
        ],
      ],
    };
    const layout = compileGeoMap(
      {
        ...mapSpec(topology),
        geo: { features: topology, projection: 'mercator' },
        data: [
          { id: 'A', value: 1 },
          { id: 'B', value: 2 },
        ],
      },
      { width: 400, height: 300 },
    );
    expect(layout.warnings.map((warning) => warning.code)).not.toContain('UNMATCHED_DATA_KEYS');
    expect(layout.features.map((feature) => feature.id)).toEqual(['B']);
  });
});

describe('boundary sources beyond the primary one', () => {
  const size = { width: 400, height: 300, dev: true };
  const warningCodes = (spec: GeoMapSpec) =>
    compileGeoMap(spec, size).warnings.map((warning) => warning.code);

  it.each([
    ['an unknown features type', { features: { type: 'Banana' } }, '/geo/detailLayers/0/features'],
    [
      'GeoJSON with an objectKey',
      { features: collection(boxFeature(FRANCE)), objectKey: 'regions' },
      '/geo/detailLayers/0/objectKey',
    ],
  ])('reports a bad detail layer source (%s) at its own path', (_, layer, path) => {
    const spec = mapSpec(regionTopology([FRANCE]));
    const errors = validationErrors({
      ...spec,
      geo: { ...spec.geo, detailLayers: [{ id: 'detail', minZoom: 2, ...layer }] },
    } as GeoMapSpec);
    expect(errors.map((error) => error.path)).toEqual([path]);
  });

  it('repairs nothing on a map that names the identity projection', () => {
    const counterclockwise = collection(
      boxFeature({ ...FRANCE, west: 0, south: 0, east: 50, north: 50 }, true),
    );
    expect(
      warningCodes({
        ...mapSpec(counterclockwise),
        geo: { features: counterclockwise, projection: 'identity' },
      }),
    ).not.toContain('WINDING_REPAIRED');
    expect(warningCodes(mapSpec(counterclockwise))).toContain('WINDING_REPAIRED');
  });

  it('reports repairs only for features of the object the map draws', () => {
    const topology = regionTopology([FRANCE, GERMANY]);
    for (const arc of topology.arcs) arc.reverse();
    const twoObjects = {
      ...topology,
      objects: {
        regions: {
          ...topology.objects.regions,
          geometries: [topology.objects.regions.geometries[0]],
        },
        others: {
          ...topology.objects.regions,
          geometries: [topology.objects.regions.geometries[1]],
        },
      },
    };
    const layout = compileGeoMap(
      {
        ...mapSpec(twoObjects),
        geo: { features: twoObjects, objectKey: 'regions', projection: 'mercator' },
      },
      size,
    );
    expect(
      layout.warnings
        .filter((warning) => warning.code === 'WINDING_REPAIRED')
        .map(({ context }) => context),
    ).toEqual([{ featureIds: ['FR'], count: 1 }]);
  });
});

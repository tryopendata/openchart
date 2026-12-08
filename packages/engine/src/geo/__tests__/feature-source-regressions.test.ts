import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { geoArea } from 'd3-geo';
import { feature as topoFeature } from 'topojson-client';
import usStates from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import worldCountries from 'world-atlas/countries-110m.json';
import { compileGeoMap } from '../../compile';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { resolveMapTopology, toMapTopology } from '../feature-source';
import { boxFeature, collection } from './fixtures/geojson-regions';
import { FRANCE, GERMANY, regionTopology } from './fixtures/region-topologies';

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
    { type: 'FeatureCollection', features: 5 },
    { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point' } }] },
    { type: 'Topology', objects: { region: { type: 'Polygon', arcs: [[0]] } }, arcs: [] },
  ])('rejects malformed $type input at the boundary', (source) => {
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
    [{ features: { type: 'Banana' } }, '/geo/detailLayers/0/features'],
    [
      { features: collection(boxFeature(FRANCE)), objectKey: 'regions' },
      '/geo/detailLayers/0/objectKey',
    ],
  ])('reports a bad detail layer source at its own path', (layer, path) => {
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

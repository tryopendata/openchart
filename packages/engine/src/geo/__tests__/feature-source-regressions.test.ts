import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { resolveMapTopology, toMapTopology } from '../feature-source';
import { boxFeature, collection } from './fixtures/geojson-regions';
import { FRANCE } from './fixtures/region-topologies';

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

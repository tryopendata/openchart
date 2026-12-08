import { describe, expect, it } from 'vitest';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { boxFeature, collection, INVALID_BOUNDARIES } from './fixtures/geojson-regions';
import { boxPolygon, EUROPE_TOPO, FRANCE } from './fixtures/region-topologies';

function errorsFor(geo: Record<string, unknown>) {
  const errors: ValidationError[] = [];
  validateGeoMapSpec(
    {
      type: 'map',
      geo: { features: EUROPE_TOPO, projection: 'mercator', ...geo },
      data: [{ id: 'FR', value: 1 }],
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: { field: 'value', type: 'quantitative' },
      },
    },
    errors,
  );
  return errors;
}

describe('validating map boundary sources', () => {
  it('keeps reporting a missing source as a missing field', () => {
    expect(errorsFor({ features: null }).map(({ path, code }) => ({ path, code }))).toEqual([
      { path: '/geo/features', code: 'MISSING_FIELD' },
    ]);
  });

  it.each(
    INVALID_BOUNDARIES.filter(([, source]) => source !== null),
  )('reports %s at /geo/features', (_name, features) => {
    expect(errorsFor({ features }).map(({ path, code }) => ({ path, code }))).toEqual([
      { path: '/geo/features', code: 'INVALID_TYPE' },
    ]);
  });

  it('reports a non-boolean rewind at /geo/rewind', () => {
    expect(errorsFor({ rewind: 'yes' }).map(({ path }) => path)).toEqual(['/geo/rewind']);
  });

  it.each([
    'objectKey',
    'fitObjectKey',
  ])('reports %s on a GeoJSON source at its authored path', (key) => {
    const errors = errorsFor({ features: collection(boxFeature(FRANCE)), [key]: 'features' });
    expect(errors.map(({ path }) => path)).toEqual([`/geo/${key}`]);
  });

  const valid = [
    ['FeatureCollection', collection(boxFeature(FRANCE))],
    ['Feature', boxFeature(FRANCE)],
    ['bare Polygon', boxPolygon(FRANCE)],
    ['Topology', EUROPE_TOPO],
  ] as const;
  it.each(valid)('accepts a valid %s', (_name, features) => {
    expect(errorsFor({ features })).toEqual([]);
  });
});

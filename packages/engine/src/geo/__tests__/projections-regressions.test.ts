import { geoConicConformal, geoPath } from 'd3-geo';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { createProjection, resolveProjectionParams } from '../projections';
import { boxPolygon, EUROPE_TOPO, FRANCE } from './fixtures/region-topologies';
import { mapCompileErrors } from './fixtures/rejection';

it('fits the path with the authored parallels and rotation', () => {
  const france = boxPolygon(FRANCE);
  const authored = createProjection(
    { type: 'conicConformal', rotate: [-20, 0], parallels: [10, 20] },
    400,
    300,
    france,
  );
  const expected = geoConicConformal()
    .rotate([-20, 0, 0])
    .parallels([10, 20])
    .fitSize([400, 300], france);

  expect(geoPath(authored)(france)).toEqual(geoPath(expected)(france));
});

it('wraps an asymmetric antimeridian midpoint before deriving azimuthal rotation', () => {
  expect(
    resolveProjectionParams('azimuthalEqualArea', {
      type: 'MultiPoint',
      coordinates: [
        [179, -3],
        [-175, 5],
      ],
    }),
  ).toEqual({ rotate: [178, -1, 0] });
});

describe('projection validation with a source-space callout', () => {
  function validateMap(projection: unknown): ValidationError[] {
    const errors: ValidationError[] = [];
    validateGeoMapSpec(
      {
        type: 'map',
        geo: { features: EUROPE_TOPO, projection },
        data: [{ id: 'FR', value: 1 }],
        encoding: {
          key: { field: 'id', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
        callouts: [
          {
            id: 'fr',
            anchor: { kind: 'coordinate', space: 'source', x: 2, y: 46 },
            text: 'France',
          },
        ],
      },
      errors,
    );
    return errors;
  }

  it('accepts an identity config with source coordinates', () => {
    expect(validateMap({ type: 'identity' })).toEqual([]);
  });

  it.each([
    [{}, '/geo/projection/type', 'MISSING_FIELD'],
    [5, '/geo/projection', 'INVALID_TYPE'],
  ])('reports the malformed projection %j without a callout error', (projection, path, code) => {
    expect(validateMap(projection)).toEqual([
      { path, code, message: expect.any(String), suggestion: expect.any(String) },
    ]);
  });
});

describe('a null projection', () => {
  const spec = (projection: unknown, insetProjection?: unknown) => ({
    type: 'map',
    geo: {
      features: EUROPE_TOPO,
      projection,
      ...(insetProjection === undefined
        ? {}
        : {
            insets: [
              {
                id: 'pl',
                label: 'Poland',
                featureIds: ['PL'],
                placement: 'bottom-left',
                width: 120,
                projection: insetProjection,
              },
            ],
          }),
    },
    data: [{ id: 'FR', value: 1 }],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
  });

  it('validates as omitted on the main map and on an inset', () => {
    const errors: ValidationError[] = [];
    validateGeoMapSpec(spec(null, null), errors);
    expect(errors).toEqual([]);
  });

  it('is rejected at compile on the main map and on an inset, where omission is not', () => {
    const size = { width: 600, height: 400 };
    expect(mapCompileErrors(spec(null, null), size)).toEqual([
      'Expected string or object at /geo/projection, got null',
      'Expected string or object at /geo/insets/0/projection, got null',
    ]);
    expect(compileGeoMap(spec(undefined), size).features.length).toBeGreaterThan(0);
  });
});

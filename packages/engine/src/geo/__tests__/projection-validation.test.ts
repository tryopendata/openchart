import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { EUROPE_TOPO } from './fixtures/region-topologies';
import { mapCompileErrors } from './fixtures/rejection';

const errorsFor = (geo: Record<string, unknown>) => {
  const errors: ValidationError[] = [];
  validateGeoMapSpec(
    {
      type: 'map',
      geo: { features: EUROPE_TOPO, ...geo },
      data: [{ id: 'FR', value: 1 }],
      encoding: { key: { field: 'id' }, color: { field: 'value', type: 'quantitative' } },
    },
    errors,
  );
  return errors;
};
const inset = (projection: unknown) => ({
  insets: [
    {
      id: 'pl',
      label: 'Poland',
      featureIds: ['PL'],
      placement: 'bottom-left',
      width: 120,
      projection,
    },
  ],
});

const INVALID: Array<[string, unknown, string]> = [
  ['an unknown name', 'conic', ''],
  ['a number', 5, ''],
  ['an array', ['mercator'], ''],
  ['a config with no type', {}, '/type'],
  ['a config with an unknown type', { type: 'conic' }, '/type'],
  ['parallels on a non-conic projection', { type: 'mercator', parallels: [10, 20] }, '/parallels'],
  ['one parallel', { type: 'conicEqualArea', parallels: [10] }, '/parallels'],
  ['a parallel past the pole', { type: 'conicEqualArea', parallels: [10, 120] }, '/parallels'],
  ['a parallel at the pole', { type: 'conicConformal', parallels: [-90, -90] }, '/parallels'],
  ['parallels at opposite poles', { type: 'conicEqualArea', parallels: [-90, 90] }, '/parallels'],
  [
    'parallels that are not numbers',
    { type: 'conicConformal', parallels: ['10', '20'] },
    '/parallels',
  ],
  ['a rotation with one angle', { type: 'conicEqualArea', rotate: [1] }, '/rotate'],
  ['a rotation with four angles', { type: 'conicEqualArea', rotate: [1, 2, 3, 4] }, '/rotate'],
  ['a rotation that is not finite', { type: 'conicEqualArea', rotate: [Number.NaN, 0] }, '/rotate'],
  ['a rotation on identity', { type: 'identity', rotate: [0, 0] }, '/rotate'],
  ['a center on albersUsa', { type: 'albersUsa', center: [0, 0] }, '/center'],
  ['a center off the globe', { type: 'mercator', center: [200, 0] }, '/center'],
  ['a center with one coordinate', { type: 'mercator', center: [2] }, '/center'],
];

describe('map projection validation', () => {
  it.each(INVALID)('rejects %s on geo.projection', (_name, projection, suffix) => {
    const errors = errorsFor({ projection });
    expect(errors.map((error) => error.path)).toEqual([`/geo/projection${suffix}`]);
    expect(errors[0].message).toMatch(/projection/i);
    expect(errors[0].suggestion).toBeTruthy();
  });

  it.each(INVALID)('rejects %s on an inset projection', (_name, projection, suffix) => {
    const errors = errorsFor({ projection: 'mercator', ...inset(projection) });
    expect(errors.map((error) => error.path)).toEqual([`/geo/insets/0/projection${suffix}`]);
  });

  it('suggests the closest projection name', () => {
    const [error] = errorsFor({ projection: 'conicEqualarea' });
    expect(error.suggestion).toContain('conicEqualArea');
  });

  it('reports each wrong parameter of one config', () => {
    const errors = errorsFor({
      projection: { type: 'conicEqualArea', rotate: [1], parallels: [10], center: [2] },
    });
    expect(errors.map((error) => error.path).sort()).toEqual([
      '/geo/projection/center',
      '/geo/projection/parallels',
      '/geo/projection/rotate',
    ]);
  });

  it.each([
    undefined,
    'albersUsa',
    'mercator',
    'equalEarth',
    'conicEqualArea',
    'conicConformal',
    'azimuthalEqualArea',
    'naturalEarth1',
    { type: 'conicEqualArea' },
    { type: 'conicEqualArea', rotate: [-10, 0], parallels: [43, 52], center: [0, 48] },
    { type: 'conicConformal', rotate: [-10, 0, 5] },
    { type: 'azimuthalEqualArea', rotate: [-10, -50] },
    { type: 'naturalEarth1', rotate: [-11, 0] },
    { type: 'mercator', center: [2, 46] },
    { type: 'identity' },
  ])('accepts %j on geo.projection and on an inset', (projection) => {
    expect(errorsFor({ projection })).toEqual([]);
    // An inset without a projection of its own is valid too.
    expect(errorsFor({ projection: 'mercator', ...inset(projection) })).toEqual([]);
  });

  it('checks a coordinate callout against the name of a config projection', () => {
    const callouts = [
      { id: 'a', anchor: { kind: 'coordinate', space: 'geographic', x: 10, y: 47 }, text: 'Alps' },
    ];
    const errors: ValidationError[] = [];
    validateGeoMapSpec(
      {
        type: 'map',
        geo: { features: EUROPE_TOPO, projection: { type: 'conicEqualArea' } },
        data: [{ id: 'FR', value: 1 }],
        encoding: { key: { field: 'id' }, color: { field: 'value', type: 'quantitative' } },
        callouts,
      },
      errors,
    );
    expect(errors).toEqual([]);
  });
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

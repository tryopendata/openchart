import atlas from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import { validateSpec } from '../../compiler/validate';
import { compileGeoMap } from '../compile-geo-map';

const OPTIONS = { width: 600, height: 400 };
const rows = [
  { id: 'r1', Lat: 30.27, Lon: -97.74 },
  { id: 'r2', Lat: 39.96, Lon: -83 },
];
const points = {
  data: rows,
  longitude: { field: 'Lon', type: 'quantitative' },
  latitude: { field: 'Lat', type: 'quantitative' },
};
const geo = { features: atlas, objectKey: 'states', projection: 'albersUsa' };

const pointsMap = (encoding: Record<string, unknown>) => ({
  type: 'map',
  geo,
  data: rows,
  encoding,
  points,
});
// albersUsa drops the five territories and says so; that warning is not about the join.
const joinWarnings = (spec: unknown) =>
  compileGeoMap(spec, OPTIONS).warnings.filter((w) => w.code !== 'NULL_PROJECTION');
const codes = (spec: unknown) => joinWarnings(spec).map((w) => w.code);

describe('points-only maps skip the region join warnings (#194)', () => {
  it('compiles the issue repro (key, no color) with no warnings', () => {
    expect(codes(pointsMap({ key: { field: 'id', type: 'nominal' } }))).toEqual([]);
  });

  it('accepts a points map with rows but no encoding.key', () => {
    const spec = pointsMap({});
    expect(validateSpec(spec).errors).toEqual([]);
    expect(joinWarnings(spec)).toEqual([]);
    expect(compileGeoMap(spec, OPTIONS).pointMarks).toHaveLength(2);
  });

  it('keeps the duplicate-key warning on a points-only map', () => {
    const spec = {
      ...pointsMap({ key: { field: 'id', type: 'nominal' } }),
      data: [...rows, rows[0]],
    };
    expect(codes(spec)).toEqual(['DUPLICATE_DATA_KEYS']);
  });

  it('still warns when a region color has unmatched keys', () => {
    const spec = {
      ...pointsMap({
        key: { field: 'id', type: 'nominal' },
        color: { field: 'Lat', type: 'quantitative' },
      }),
    };
    expect(codes(spec)).toEqual(['UNMATCHED_DATA_KEYS', 'UNMATCHED_FEATURES']);
  });

  it('still rejects a malformed encoding.key on a points-only map', () => {
    for (const key of [{}, { field: 42 }, { field: '' }]) {
      const result = validateSpec(pointsMap({ key }));
      expect(result.errors.map((e) => e.path)).toContain('/encoding/key/field');
    }
  });

  it('still requires encoding.key for a colored map with rows', () => {
    const result = validateSpec(pointsMap({ color: { field: 'Lat', type: 'quantitative' } }));
    expect(result.errors.map((e) => e.path)).toContain('/encoding/key');
  });

  it('still requires encoding.key for a map with no points layer', () => {
    const { points: _points, ...noPoints } = pointsMap({});
    const result = validateSpec(noPoints);
    expect(result.errors.map((e) => e.path)).toContain('/encoding/key');
  });
});

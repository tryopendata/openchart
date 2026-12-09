import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../compile-geo-map';
import { joinDataToFeatures } from '../join';

const square = (x: number) => ({
  type: 'Polygon' as const,
  coordinates: [
    [
      [x, 0],
      [x + 1, 0],
      [x + 1, 1],
      [x, 1],
      [x, 0],
    ],
  ],
});
const features = {
  type: 'FeatureCollection' as const,
  features: [
    { type: 'Feature' as const, id: 'A', properties: { name: 'Alpha' }, geometry: square(0) },
    { type: 'Feature' as const, id: 'B', properties: { name: 'Beta' }, geometry: square(2) },
    { type: 'Feature' as const, id: 'C', properties: { name: 'Gamma' }, geometry: square(4) },
  ],
};
const featureObjs = features.features.map(({ id, properties }) => ({ id, properties }));

describe('duplicate map keys (#205)', () => {
  it('reports a duplicated key once, not also as unmatched', () => {
    const { warnings } = compileGeoMap(
      {
        type: 'map',
        geo: { features },
        data: [
          { key: 'A', value: 1 },
          { key: 'B', value: 2 },
          { key: 'B', value: 3 },
        ],
        encoding: {
          key: { field: 'key', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      { width: 400, height: 200 },
    );
    expect(warnings.map((w) => w.code)).toEqual(['DUPLICATE_DATA_KEYS', 'UNMATCHED_FEATURES']);
    expect(warnings.find((w) => w.code === 'UNMATCHED_FEATURES')?.message).toMatch(
      /^1 geo feature\(s\)/,
    );
  });

  it('leaves the duplicated feature unjoined and still reports genuinely unmatched keys', () => {
    const result = joinDataToFeatures(
      featureObjs,
      [
        { key: 'A', value: 1 },
        { key: 'B', value: 2 },
        { key: 'B', value: 3 },
        { key: 'Z', value: 4 },
      ],
      'key',
      'id',
    );
    expect([...result.joined.keys()]).toEqual(['A']);
    expect(result.warnings.map((w) => [w.code, w.context])).toEqual([
      ['DUPLICATE_DATA_KEYS', { keys: ['B'] }],
      ['UNMATCHED_DATA_KEYS', { keys: ['Z'] }],
      ['UNMATCHED_FEATURES', { count: 1 }],
    ]);
  });

  it('keeps duplicates that only match case-insensitively on the ambiguous path', () => {
    const result = joinDataToFeatures(
      featureObjs,
      [
        { key: 'A', value: 1 },
        { key: 'b', value: 2 },
        { key: 'b', value: 3 },
      ],
      'key',
      'id',
    );
    expect([...result.joined.keys()]).toEqual(['A']);
    expect(result.warnings.map((w) => w.code)).toContain('AMBIGUOUS_DATA_KEYS');
    expect(result.warnings.find((w) => w.code === 'AMBIGUOUS_DATA_KEYS')?.context).toEqual({
      keys: ['B'],
    });
  });
});

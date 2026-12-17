/** Inherited data and channels stay attached to the layer that supplied them. */
import { describe, expect, it } from 'vitest';
import { compile, validateSpec } from '../index';

const data = [{ country: 'Canada', amount: 120 }];
const x = { field: 'country', type: 'nominal' };
const y = { field: 'amount', type: 'quantitative' };
const leaf = { mark: 'bar' };

describe('inherited layer validation', () => {
  it('inherits separate channels and transforms through intermediate layers', () => {
    const spec = {
      data,
      encoding: { x },
      transform: [{ calculate: { op: '*', field: 'amount', value: 2 }, as: 'double' }],
      layer: [{ encoding: { y: { ...y, field: 'double' } }, layer: [leaf] }],
    };
    const before = structuredClone(spec);
    expect(validateSpec(spec).errors).toEqual([]);
    const normalized = compile(spec).spec;
    expect(normalized).toMatchObject({ data, encoding: { x, y: { ...y, field: 'double' } } });
    expect(spec).toEqual(before);
  });

  for (const [name, spec, path] of [
    [
      'outer field',
      {
        data,
        encoding: { x: { ...x, field: 'missing' } },
        layer: [{ encoding: { y }, layer: [leaf] }],
      },
      '/encoding/x/field',
    ],
    [
      'inner field',
      {
        data,
        encoding: { x, y },
        layer: [{ encoding: { y: { ...y, field: 'missing' } }, layer: [leaf] }],
      },
      '/layer/0/encoding/y/field',
    ],
    [
      'leaf field',
      {
        data,
        encoding: { x, y },
        layer: [{ layer: [{ ...leaf, encoding: { x: { ...x, field: 'missing' } } }] }],
      },
      '/layer/0/layer/0/encoding/x/field',
    ],
    [
      'inherited transform after a root transform',
      {
        data,
        encoding: { x, y },
        transform: [{ calculate: { op: '*', field: 'amount', value: 2 }, as: 'double' }],
        layer: [
          {
            transform: [{ downsample: { points: 2, x: 'amount', y: 'double' } }],
            layer: [leaf],
          },
        ],
      },
      '/layer/0/transform/0/downsample/points',
    ],
    [
      'empty override',
      {
        data,
        encoding: { x, y },
        layer: [{ data: [], layer: [leaf] }],
      },
      '/layer/0/data',
    ],
    ['no data', { encoding: { x, y }, layer: [{ layer: [leaf] }] }, '/layer/0/layer/0/data'],
    ['no encoding', { data, layer: [{ layer: [leaf] }] }, '/layer/0/layer/0/encoding'],
  ] as const) {
    it(`reports ${name} at its authored path`, () => {
      const before = structuredClone(spec);
      expect(validateSpec(spec).errors.map((problem) => problem.path)).toEqual([path]);
      expect(() => compile(spec)).toThrow(path);
      expect(spec).toEqual(before);
    });
  }
});

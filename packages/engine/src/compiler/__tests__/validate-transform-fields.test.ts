/** Ordered reads of source and derived columns through the public validator. */
import { expect, it } from 'vitest';
import { validateSpec } from '../validate';

const data = [{ k: 'A', a: 2, b: 8 }];
const point = { mark: 'point', data, encoding: { x: { field: 'a' }, y: { field: 'b' } } };
const total = { op: 'sum', field: 'a', as: 'total' };
const aggregate = { aggregate: [total], groupby: ['k'] };
const after = {
  ...point,
  transform: [aggregate],
  encoding: { x: { field: 'k' }, y: { field: 'total' } },
};

function missing(spec: unknown, paths: string[]) {
  const snapshot = structuredClone(spec);
  expect(validateSpec(spec).errors).toEqual(
    paths.map((path) =>
      expect.objectContaining({
        path,
        code: 'DATA_FIELD_MISSING',
        suggestion: expect.stringMatching(/column|field/i),
      }),
    ),
  );
  expect(spec).toEqual(snapshot);
}

it.each([
  [
    { filter: { and: [{ or: [{ not: { field: 'typo', gt: 0 } }] }] } },
    'filter/and/0/or/0/not/field',
  ],
  [{ calculate: { field: 'a', op: '+', field2: 'later' }, as: 'later' }, 'calculate/field2'],
  [{ bin: true, field: 'typo', as: 'edge' }, 'field'],
  [{ timeUnit: 'year', field: 'typo', as: 'year' }, 'field'],
  [{ downsample: { x: 'a', y: ['b', 'typo'], points: 3 } }, 'downsample/y/1'],
  [{ downsample: { x: 'typo', y: 'b', points: 3 } }, 'downsample/x'],
  [{ window: [total], sort: [{ field: 'total' }] }, 'sort/0/field'],
  [{ joinaggregate: [total], groupby: ['typo'] }, 'groupby/0'],
  [{ fold: ['typo'] }, 'fold/0'],
  [{ density: 'typo', groupby: ['a', 'b'] }, 'density'],
] as const)('checks %j before writing any outputs', (step, path) => {
  missing({ ...point, transform: [step] }, [`/transform/0/${path}`]);
});

it.each([
  'aggregate',
  'window',
  'joinaggregate',
])('keeps %s sibling outputs out of scope', (key) => {
  const step = {
    [key]: [total, { ...total, field: 'total', as: 'second' }],
    groupby: ['a', 'b'],
    ...(key === 'window' ? { sort: [] } : {}),
  };
  missing({ ...point, transform: [step] }, [`/transform/0/${key}/1/field`]);
});

it('resolves inherited inputs in order and reports dropped columns at their authors', () => {
  missing(
    {
      data,
      transform: [aggregate],
      encoding: { x: { field: 'a' } },
      layer: [
        {
          layer: [
            {
              mark: 'point',
              transform: [{ filter: { field: 'b', gt: 0 } }],
              encoding: { y: { field: 'total' } },
            },
          ],
        },
      ],
    },
    ['/layer/0/layer/0/transform/0/filter/field', '/encoding/x/field'],
  );
});

it('checks all consumers against the surviving aggregate columns', () => {
  missing(
    {
      ...after,
      encoding: {
        ...after.encoding,
        x: { field: 'k', sort: { field: 'a' } },
        y: { field: 'b' },
        tooltip: [{ field: 'a' }],
        description: { field: 'b' },
        key: { field: 'a' },
        color: {
          condition: [{ test: { not: { field: 'b', valid: true } }, field: 'a' }],
          value: 'red',
        },
      },
    },
    [
      '/encoding/x/sort/field',
      '/encoding/y/field',
      '/encoding/tooltip/0/field',
      '/encoding/description/field',
      '/encoding/key/field',
      '/encoding/color/condition/0/test/not/field',
      '/encoding/color/condition/0/field',
    ],
  );
});

it('checks a density output before a later filter and drops raw columns', () => {
  missing(
    {
      ...point,
      transform: [{ density: 'a', as: ['a', 'height'] }, { filter: { field: 'height', gt: 0 } }],
    },
    ['/encoding/y/field'],
  );
});

it('exposes fold defaults and removes folded fields', () => {
  missing(
    {
      ...point,
      transform: [{ fold: ['a'] }],
      encoding: { ...point.encoding, y: { field: 'value' }, color: { field: 'key' } },
    },
    ['/encoding/x/field'],
  );
});

it('permits a later calculation to replace an existing column and its type', () => {
  const transform = [
    { calculate: { field: 'a', op: 'abs' }, as: 'k' },
    { calculate: { field: 'k', op: '*', value: 2 }, as: 'twice' },
  ];
  expect(
    validateSpec({
      ...point,
      transform,
      encoding: { x: { field: 'k', type: 'quantitative' }, y: { field: 'twice' } },
    }).errors,
  ).toEqual([]);
});

it.each([
  [{ bin: true, field: 'a', as: ['edge', 'edge'] }, 'as/1'],
  [{ joinaggregate: [total, total] }, 'joinaggregate/1/as'],
  [{ density: 'a', groupby: ['k'], as: ['k', 'height'] }, 'as/0'],
] as const)('rejects ambiguous outputs in %j', (step, path) => {
  expect(
    validateSpec({
      ...point,
      transform: [step],
      encoding: { x: { field: 'k' }, y: { field: 'k' } },
    }).errors,
  ).toEqual([
    expect.objectContaining({
      code: 'INVALID_VALUE',
      path: `/transform/0/${path}`,
      suggestion: expect.stringMatching(/distinct|unique/),
    }),
  ]);
});

it('rejects malformed wrapped rows before reading transform fields', () => {
  expect(
    validateSpec({
      ...point,
      data: { values: [...data, null] },
      transform: [{ filter: { field: 'missing', gt: 0 } }],
    }).errors,
  ).toEqual([expect.objectContaining({ path: '/data/values/1', code: 'INVALID_TYPE' })]);
});

it.each([
  [{ calculate: { op: 'abs', field: '' }, as: 'n' }, 'calculate/field'],
  [{ filter: { field: ' ', gt: 0 } }, 'filter/field'],
  [{ window: [{ op: 'rank', field: 'a', as: '' }], sort: [] }, 'window/0/as'],
] as const)('rejects blank field names in %j', (step, path) => {
  expect(validateSpec({ ...point, transform: [step] }).errors).toEqual([
    expect.objectContaining({
      path: `/transform/0/${path}`,
      code: 'INVALID_VALUE',
      suggestion: expect.stringMatching(/name/),
    }),
  ]);
});

it('reports malformed time units without coercing the unit to a string', () => {
  const step = { timeUnit: { toString: null }, field: 'a', as: 'period', output: 'start' };
  expect(validateSpec({ ...point, transform: [step] }).errors.map((e) => e.path)).toEqual([
    '/transform/0/timeUnit',
  ]);
});

it('rejects a prototype property as a channel without reading it as a rule', () => {
  const spec = { ...point, encoding: { ...point.encoding, constructor: { field: 'a' } } };
  expect(validateSpec(spec).errors.map((e) => e.path)).toEqual(['/encoding/constructor']);
});

it('does not silently overwrite a retained value column with a default fold name', () => {
  expect(
    validateSpec({ ...point, data: [{ ...data[0], value: 1 }], transform: [{ fold: ['k'] }] })
      .errors,
  ).toEqual([
    expect.objectContaining({
      path: '/transform/0/fold',
      code: 'INVALID_VALUE',
      suggestion: expect.stringMatching(/as/),
    }),
  ]);
});

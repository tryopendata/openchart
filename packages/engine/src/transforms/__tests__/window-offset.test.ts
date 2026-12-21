/** Window offsets at the transform, authored chart and inherited layer boundaries. */
import type { LayerSpec, WindowTransform } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart, compileLayer, runTransforms, validateSpec } from '../../index';
import { runWindow } from '../window';

const data = [{ v: 0 }, { v: 2 }, { v: 6 }];
const encoding = {
  x: { field: 'v', type: 'quantitative' },
  y: { field: 'v', type: 'quantitative' },
};
const operations = ['lag', 'lead', 'diff', 'pct_change'] as const;
const sort = [{ field: 'v' }];

function comparisons(offset?: number): WindowTransform {
  return {
    window: operations.map((op) => ({
      op,
      field: 'v',
      as: op,
      ...(offset === undefined ? {} : { offset }),
    })),
    sort,
  };
}

const adjacent = [
  { v: 0, lag: null, lead: 2, diff: null, pct_change: null },
  { v: 2, lag: 0, lead: 6, diff: 2, pct_change: null },
  { v: 6, lag: 2, lead: null, diff: 4, pct_change: 2 },
];
const outside = data.map(({ v }) => ({ v, lag: null, lead: null, diff: null, pct_change: null }));

it.each([
  { offset: undefined, rows: adjacent },
  { offset: 1, rows: adjacent },
  {
    offset: 0,
    rows: [
      { v: 0, lag: 0, lead: 0, diff: 0, pct_change: null },
      { v: 2, lag: 2, lead: 2, diff: 0, pct_change: 0 },
      { v: 6, lag: 6, lead: 6, diff: 0, pct_change: 0 },
    ],
  },
  { offset: 3, rows: outside },
  { offset: Number.MAX_SAFE_INTEGER, rows: outside },
])('reads comparison rows at offset $offset', ({ offset, rows }) => {
  const transform = [comparisons(offset)];
  const chart = { data, mark: 'point', encoding, transform };
  expect(validateSpec(chart)).toEqual({ valid: true, normalized: chart, errors: [] });
  expect(runTransforms(data, transform)).toEqual(rows);
});

it('keeps signed frame bounds independent of comparison offsets', () => {
  const transform: WindowTransform[] = [
    {
      ...comparisons(1),
      frame: [-1, 1],
      window: [...comparisons(1).window, { op: 'sum', field: 'v', as: 'total' }],
    },
  ];
  const chart = { data, mark: 'point', encoding, transform };
  expect(validateSpec(chart)).toEqual({ valid: true, normalized: chart, errors: [] });
  expect(runTransforms(data, transform)).toEqual([
    { ...adjacent[0], total: 2 },
    { ...adjacent[1], total: 8 },
    { ...adjacent[2], total: 8 },
  ]);
});

function offsetErrors(prefix: string) {
  return operations.map((op, i) => ({
    path: `${prefix}/window/${i}/offset`,
    code: 'INVALID_VALUE',
    message: `The ${op} offset must be a nonnegative safe integer.`,
    suggestion: 'Use 0 for the current row or omit offset for a distance of 1.',
  }));
}

it.for([
  -1,
  0.5,
  Number.MAX_SAFE_INTEGER + 1,
  NaN,
  Infinity,
  -Infinity,
  '1',
  '',
  null,
  false,
  {},
  [1],
  1n,
])('rejects offset %# %s for every comparison before indexing', (offset) => {
  const invalid = comparisons(offset as number);
  const transform = [comparisons(), invalid];
  const chart = { data, mark: 'point', encoding, transform };
  const errors = offsetErrors('/transform/1');
  expect(validateSpec(chart)).toEqual({ valid: false, errors, normalized: null });
  expect(() => compileChart(chart, { width: 480, height: 300 })).toThrow(
    expect.objectContaining({ code: 'INVALID_SPEC', errors }),
  );
  expect(() => runTransforms(data, transform)).toThrow(
    expect.objectContaining({ code: 'INVALID_SPEC', errors: offsetErrors('/1') }),
  );
});

it('rejects invalid offsets even with no rows to index', () => {
  expect(() => runWindow([], comparisons(-1))).toThrow(
    expect.objectContaining({ code: 'INVALID_SPEC', errors: offsetErrors('') }),
  );
  expect(() => runTransforms([], [comparisons(-1)])).toThrow('/0/window/0/offset');
});

it('reports a shared nested transform once at its author', () => {
  const spec: unknown = {
    data: { values: data },
    encoding,
    transform: [comparisons()],
    layer: [{ transform: [comparisons(-1)], layer: [{ mark: 'point' }, { mark: 'point' }] }],
  };
  const errors = offsetErrors('/layer/0/transform/0');
  expect(validateSpec(spec)).toEqual({ valid: false, errors, normalized: null });
  expect(() => compileLayer(spec as LayerSpec, { width: 480, height: 300 })).toThrow(
    expect.objectContaining({ code: 'INVALID_SPEC', errors }),
  );
});

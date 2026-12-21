import { expect, it } from 'vitest';
import { compileChart, validateSpec } from '../../index';

const options = { width: 660, height: 420 };

const data = [
  { k: 'A', v: 100 },
  { k: 'C', v: 77 },
  { k: 'A', v: 1 },
  { k: 'B', v: 6 },
];
it('ranks only records remaining after filtering', () => {
  const chart = {
    data,
    mark: 'bar',
    transform: [{ filter: { field: 'v', lt: 10 } }],
    encoding: {
      x: { field: 'k', type: 'nominal', sort: '-y' },
      y: { field: 'v', type: 'quantitative' },
    },
  };
  expect(validateSpec(chart).errors).toEqual([]);
  expect(compileChart(chart, options).axes.x?.ticks.map((t) => t.label)).toEqual(['B', 'A']);
});
it('bins a calculated field with the same edges and frequencies as materialized rows', () => {
  const chart = {
    data,
    mark: 'histogram',
    encoding: { x: { field: 'amount', type: 'quantitative' } },
  };
  const precomputed = { ...chart, data: data.map((row) => ({ ...row, amount: row.v * 10 })) };
  const computed = {
    ...chart,
    transform: [{ calculate: { op: '*', field: 'v', value: 10 }, as: 'amount' }],
  };
  expect(compileChart(computed, options).marks).toEqual(compileChart(precomputed, options).marks);
});

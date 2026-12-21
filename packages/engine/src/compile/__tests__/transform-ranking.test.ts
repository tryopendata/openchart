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
const facetRows = [
  { panel: 'P', k: 'A', v: 8 },
  { panel: 'P', k: 'B', v: 4 },
  { panel: 'Q', k: 'A', v: 1 },
  { panel: 'Q', k: 'B', v: 7 },
];
const categorical = { field: 'k', type: 'nominal', sort: '-y' };
const value = { field: 'v', type: 'quantitative' };
const panel = { field: 'panel', type: 'ordinal' };
it.each([
  'column',
  'row',
] as const)('ranks a %s independently by default and obeys shared scale requests', (direction) => {
  const horizontal = direction === 'row';
  const channel = horizontal ? 'y' : 'x';
  const encoding = horizontal
    ? { y: { ...categorical, sort: '-x' }, x: value, row: panel }
    : { x: categorical, y: value, column: panel };
  const chart = { data: facetRows, mark: 'bar', encoding };
  function orders(spec: unknown) {
    return compileChart(spec, { width: 850, height: 600 }).facet?.panels.map((panel) =>
      panel.marks
        .filter((m) => m.type === 'rect')
        .sort((a, b) => (horizontal ? a.y - b.y : a.x - b.x))
        .map((m) => m.data?.k),
    );
  }
  expect(orders(chart)).toEqual([
    ['A', 'B'],
    ['B', 'A'],
  ]);
  expect(orders({ ...chart, resolve: { scale: { [channel]: 'shared' } } })).toEqual([
    ['B', 'A'],
    ['B', 'A'],
  ]);
});
it.each([
  'ascending',
  'descending',
])('ranks missing measures last in %s order and keeps ties stable', (order) => {
  const data = [
    { k: 'none', v: null },
    { k: 'two', v: 2 },
    { k: 'same', v: 2 },
    { k: 'low', v: -1 },
  ];
  const x = { ...categorical, sort: { field: 'v', op: 'mean', order } };
  const axis = compileChart({ data, mark: 'bar', encoding: { x, y: value } }, options).axes.x;
  expect(axis?.ticks.map((t) => t.label)).toEqual(
    order === 'ascending' ? ['low', 'two', 'same', 'none'] : ['two', 'same', 'low', 'none'],
  );
});
it('ranks a calculated measure once per category before splitting bars into series', () => {
  const data = [
    { k: 'A', team: 'red', v: 4 },
    { k: 'A', team: 'blue', v: 0 },
    { k: 'A', team: 'blue', v: 0 },
    { k: 'B', team: 'red', v: 1.5 },
  ];
  const chart = {
    mark: 'bar',
    data,
    transform: [{ calculate: { op: '*', field: 'v', value: 10 }, as: 'score' }],
    encoding: {
      x: categorical,
      y: { field: 'score', type: 'quantitative', aggregate: 'mean' },
      color: { field: 'team', type: 'nominal' },
    },
  };
  const view = compileChart(chart, options);
  expect(view.axes.x?.ticks.map((t) => t.label)).toEqual(['B', 'A']);
});
it('does not let omitted or hidden categories override a listed rank', () => {
  const chart = {
    mark: 'bar',
    data,
    encoding: { x: { ...categorical, sort: ['B', 'missing', 'B'] }, y: value },
    transform: [{ filter: { field: 'v', lt: 10 } }],
  };
  expect(compileChart(chart, options).axes.x?.ticks.map((t) => t.label)).toEqual(['B', 'A']);
  const controlled = {
    ...chart,
    encoding: { ...chart.encoding, x: { ...categorical, scale: { domain: ['C', 'B', 'A'] } } },
  };
  expect(compileChart(controlled, options).axes.x?.ticks.map((t) => t.label)).toEqual([
    'C',
    'B',
    'A',
  ]);
});

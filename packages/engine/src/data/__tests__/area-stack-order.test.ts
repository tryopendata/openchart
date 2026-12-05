import type { ChartLayout, ChartSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';
import { diagnoseChart } from '../../design/diagnostics';

const options = { width: 680, height: 400, onWarn: () => {} };
const data = [
  { x: 3, series: 'B', y: 3, rank: 10 },
  { x: 3, series: 'C', y: 2, rank: 9 },
  { x: 3, series: 'A', y: 1, rank: 9 },
  { x: 1, series: 'B', y: 4, rank: 1 },
  { x: 1, series: 'C', y: 5, rank: 2 },
  { x: 1, series: 'A', y: 6, rank: 3 },
];
const encoding = {
  x: { field: 'x', type: 'quantitative' },
  y: { field: 'y', type: 'quantitative' },
  color: { field: 'series', type: 'nominal' },
};
const spec = { mark: 'area', data, encoding };
// Highlight also changes the paint order. Read the stack from the bands' baselines.
const seriesOrder = ({ marks }: Pick<ChartLayout, 'marks'>) =>
  marks
    .filter((mark) => mark.type === 'area')
    .sort((a, b) => b.bottomPoints[0].y - a.bottomPoints[0].y)
    .map((mark) => mark.seriesKey);

function ordered(order: object, changes: object = {}) {
  return { ...spec, encoding: { ...encoding, order, ...changes } };
}

it('orders numeric values at the largest x and preserves ties in both directions', () => {
  expect(seriesOrder(compileChart(ordered({ field: 'rank' }), options))).toEqual(['C', 'A', 'B']);
  expect(
    seriesOrder(compileChart(ordered({ field: 'rank', sort: 'descending' }), options)),
  ).toEqual(['B', 'C', 'A']);
});

it('uses the latest time across ISO dates with different timezone offsets', () => {
  const dates = data.map((row) => ({
    ...row,
    x: row.x === 3 ? '2024-01-01T21:00:00Z' : '2024-01-02T00:00:00+04:00',
  }));
  const input = ordered({ field: 'rank' }, { x: { field: 'x', type: 'temporal' } });
  expect(seriesOrder(compileChart({ ...input, data: dates }, options))).toEqual(['C', 'A', 'B']);
});

it('uses each series’s last-seen row on an ordinal x axis', () => {
  const input = ordered(
    { field: 'rank', sort: 'descending' },
    { x: { field: 'x', type: 'ordinal' } },
  );
  expect(seriesOrder(compileChart(input, options))).toEqual(['A', 'C', 'B']);
});

it('compares strings lexically and parses them numerically when explicitly quantitative', () => {
  const stringRanks = data.map((row) => ({ ...row, rank: String(row.rank) }));
  expect(
    seriesOrder(compileChart({ ...ordered({ field: 'rank' }), data: stringRanks }, options)),
  ).toEqual(['B', 'C', 'A']);
  expect(
    seriesOrder(
      compileChart(
        { ...ordered({ field: 'rank', type: 'quantitative' }), data: stringRanks },
        options,
      ),
    ),
  ).toEqual(['C', 'A', 'B']);
});

it.each(['ordinal', 'nominal'])('keeps numeric ranks numeric with an explicit %s type', (type) => {
  const ranked = data.map((row) => ({
    ...row,
    rank: row.series === 'C' ? 2 : row.series === 'A' ? 9 : 10,
  }));
  expect(
    seriesOrder(compileChart({ ...ordered({ field: 'rank', type }), data: ranked }, options)),
  ).toEqual(['C', 'A', 'B']);
});

it('compares a mix of numeric and string ranks as strings', () => {
  const mixed = data.map((row) => ({ ...row, rank: row.series === 'C' ? '9' : row.rank }));
  expect(
    seriesOrder(compileChart({ ...ordered({ field: 'rank' }), data: mixed }, options)),
  ).toEqual(['B', 'C', 'A']);
});

const unsorted = [
  { x: 2, y: 1, series: 'B', rank: 1 },
  { x: 2, y: 2, series: 'A', rank: 1 },
  { x: 2, y: 3, series: 'C', rank: 1 },
  { x: 1, y: 2, series: 'A', rank: 1 },
  { x: 1, y: 3, series: 'C', rank: 1 },
  { x: 1, y: 1, series: 'B', rank: 1 },
];

it('promotes highlighted series in the stack’s first-seen order when rows are unsorted', () => {
  const color = { ...encoding.color, highlight: ['A', 'B'] };
  expect(
    seriesOrder(
      compileChart({ ...spec, data: unsorted, encoding: { ...encoding, color } }, options),
    ),
  ).toEqual(['A', 'B', 'C']);
});

it('keeps ties in the stack’s first-seen order when rows are unsorted', () => {
  const input = { ...ordered({ field: 'rank', sort: 'descending' }), data: unsorted };
  expect(seriesOrder(compileChart(input, options))).toEqual(['A', 'C', 'B']);
});

it('orders by series name when the order field is the color field', () => {
  expect(seriesOrder(compileChart(ordered({ field: 'series' }), options))).toEqual(['A', 'B', 'C']);
  const highlighted = ordered(
    { field: 'series' },
    { color: { ...encoding.color, highlight: 'C' } },
  );
  expect(seriesOrder(compileChart(highlighted, options))).toEqual(['A', 'B', 'C']);
});

it('keeps missing last-row values in their first-seen positions', () => {
  const sparse = [
    { x: 3, series: 'C', y: 2 },
    { x: 3, series: 'B', y: 3, rank: 10 },
    { x: 3, series: 'D', y: 4, rank: null },
    { x: 3, series: 'A', y: 1, rank: 1 },
    { x: 1, series: 'C', y: 2, rank: 20 },
    { x: 1, series: 'A', y: 1, rank: 1 },
    { x: 1, series: 'D', y: 4, rank: null },
    { x: 1, series: 'B', y: 3, rank: 10 },
  ];
  expect(
    seriesOrder(compileChart({ ...ordered({ field: 'rank' }), data: sparse }, options)),
  ).toEqual(['C', 'A', 'D', 'B']);
});

it('stacks highlighted series first in data order, independent of chip order', () => {
  for (const highlight of [
    ['A', 'missing', 'C'],
    ['C', 'A', 'missing'],
  ]) {
    const input = { ...spec, encoding: { ...encoding, color: { ...encoding.color, highlight } } };
    expect(seriesOrder(compileChart(input, options))).toEqual(['C', 'A', 'B']);
  }
});

it('keeps default order with empty or unknown highlights and only reorders a streamgraph explicitly', () => {
  expect(seriesOrder(compileChart(spec, options))).toEqual(['B', 'C', 'A']);
  for (const highlight of [[], ['unknown']]) {
    const input = { ...spec, encoding: { ...encoding, color: { ...encoding.color, highlight } } };
    expect(seriesOrder(compileChart(input, options))).toEqual(['B', 'C', 'A']);
  }
  const centered = {
    ...encoding,
    y: { ...encoding.y, stack: 'center' },
    color: { ...encoding.color, highlight: 'A' },
  };
  expect(seriesOrder(compileChart({ ...spec, encoding: centered }, options))).toEqual([
    'B',
    'C',
    'A',
  ]);
  expect(seriesOrder(compileChart(ordered({ field: 'rank' }, centered), options))).toEqual([
    'C',
    'A',
    'B',
  ]);
});

it('leaves an area without a color field unchanged when order is supplied', () => {
  const single = { ...spec, encoding: { x: encoding.x, y: encoding.y } };
  expect(
    compileChart({ ...single, encoding: { ...single.encoding, order: { field: 'rank' } } }, options)
      .marks,
  ).toEqual(compileChart(single, options).marks);
});

it('resolves the last values and stack order in each facet independently', () => {
  const east = data.map((row) => ({ ...row, region: 'East' }));
  const west = data.map((row) => ({ ...row, rank: -row.rank, region: 'West' }));
  const input = ordered(
    { field: 'rank' },
    { facet: { field: 'region', type: 'nominal', columns: 2 } },
  );
  const layout = compileChart({ ...input, data: [...east, ...west] }, options);
  expect(layout.facet?.panels.map(seriesOrder)).toEqual([
    ['C', 'A', 'B'],
    ['B', 'C', 'A'],
  ]);
});

it('compiles shared order for an area layer and ignores it on a line with different data', () => {
  const line = data.map(({ x, y, series }) => ({ x, y, series }));
  const layout = compileLayer(
    {
      data,
      encoding: {
        ...encoding,
        x: { field: 'x', type: 'ordinal' },
        order: { field: 'rank', sort: 'descending' },
      },
      layer: [
        { mark: 'area' },
        { mark: 'line', data: line, encoding: { x: { field: 'x', type: 'ordinal' } } },
      ],
    },
    options,
  );
  expect(seriesOrder(layout)).toEqual(['A', 'C', 'B']);
  expect(
    layout.marks.flatMap((mark) =>
      mark.type === 'line' && mark.key?.startsWith('layer:1:') ? [mark.seriesKey] : [],
    ),
  ).toEqual(['B', 'C', 'A']);
});

it('uses the same order for signed stack bounds and authored-domain diagnostics', () => {
  const signed: ChartSpec = {
    mark: 'area',
    data: [1, 2].flatMap((x) => [
      { x, y: 10, series: 'A' },
      { x, y: -20, series: 'B' },
    ]),
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative', scale: { domain: [-20, 0] } },
      color: { field: 'series', type: 'nominal' },
    },
  };
  const reverse: ChartSpec = {
    ...signed,
    encoding: { ...signed.encoding, order: { field: 'series', sort: 'descending' } },
  };
  const outside = (input: ChartSpec) =>
    diagnoseChart(input, compileChart(input, options))
      .filter((diagnostic) => diagnostic.code === 'data.outside-domain')
      .map(({ path, message }) => [path, message]);
  expect(outside(signed)).toEqual([
    ['/encoding/y/scale', '2 observations fall outside the y axis domain (-20 to 0).'],
  ]);
  expect(outside(reverse)).toEqual([]);
  const auto: ChartSpec = {
    ...reverse,
    encoding: {
      ...reverse.encoding,
      y: { field: 'y', type: 'quantitative', scale: { nice: false } },
    },
  };
  expect(compileChart(auto, options).axes.y?.ticks.map(({ value }) => value)).toEqual([
    -20, -15, -10, -5, 0,
  ]);
});

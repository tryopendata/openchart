import type { ChartSpec, RectMark } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { runAggregate } from '../aggregate';

describe('runAggregate', () => {
  const data = [
    { region: 'North', product: 'A', revenue: 100, qty: 10 },
    { region: 'North', product: 'B', revenue: 200, qty: 20 },
    { region: 'South', product: 'A', revenue: 150, qty: 15 },
    { region: 'South', product: 'B', revenue: 250, qty: 25 },
    { region: 'South', product: 'A', revenue: 50, qty: 5 },
  ];

  it('computes sum aggregate grouped by one field', () => {
    const result = runAggregate(data, {
      aggregate: [{ op: 'sum', field: 'revenue', as: 'total_revenue' }],
      groupby: ['region'],
    });

    // One row per group in first-seen order, carrying only the group field and the result.
    expect(result).toEqual([
      { region: 'North', total_revenue: 300 },
      { region: 'South', total_revenue: 450 },
    ]);
  });

  it('computes mean aggregate', () => {
    const result = runAggregate(data, {
      aggregate: [{ op: 'mean', field: 'revenue', as: 'avg_revenue' }],
      groupby: ['region'],
    });

    expect(result).toEqual([
      { region: 'North', avg_revenue: 150 }, // (100+200)/2
      { region: 'South', avg_revenue: 150 }, // (150+250+50)/3
    ]);
  });

  it('computes count aggregate', () => {
    const result = runAggregate(data, {
      aggregate: [{ op: 'count', field: 'revenue', as: 'num_rows' }],
      groupby: ['region'],
    });

    expect(result).toEqual([
      { region: 'North', num_rows: 2 },
      { region: 'South', num_rows: 3 },
    ]);
  });

  it('computes median aggregate', () => {
    const result = runAggregate(data, {
      aggregate: [{ op: 'median', field: 'revenue', as: 'med_revenue' }],
      groupby: ['region'],
    });

    expect(result).toEqual([
      { region: 'North', med_revenue: 150 }, // median of [100, 200]
      { region: 'South', med_revenue: 150 }, // median of [50, 150, 250]
    ]);
  });

  it('computes min and max aggregates', () => {
    const result = runAggregate(data, {
      aggregate: [
        { op: 'min', field: 'revenue', as: 'min_rev' },
        { op: 'max', field: 'revenue', as: 'max_rev' },
      ],
      groupby: ['region'],
    });

    expect(result).toEqual([
      { region: 'North', min_rev: 100, max_rev: 200 },
      { region: 'South', min_rev: 50, max_rev: 250 },
    ]);
  });

  it('supports multiple groupby fields', () => {
    const result = runAggregate(data, {
      aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }],
      groupby: ['region', 'product'],
    });

    expect(result).toEqual([
      { region: 'North', product: 'A', total: 100 },
      { region: 'North', product: 'B', total: 200 },
      { region: 'South', product: 'A', total: 200 }, // 150 + 50
      { region: 'South', product: 'B', total: 250 },
    ]);
  });

  it('supports multiple aggregate ops in one transform', () => {
    const result = runAggregate(data, {
      aggregate: [
        { op: 'sum', field: 'revenue', as: 'total_rev' },
        { op: 'mean', field: 'qty', as: 'avg_qty' },
      ],
      groupby: ['region'],
    });

    expect(result).toEqual([
      { region: 'North', total_rev: 300, avg_qty: 15 }, // (10+20)/2
      { region: 'South', total_rev: 450, avg_qty: 15 }, // (15+25+5)/3
    ]);
  });

  it('computes variance aggregate', () => {
    const result = runAggregate(data, {
      aggregate: [{ op: 'variance', field: 'revenue', as: 'var_rev' }],
      groupby: ['region'],
    });

    // Population variance. North [100, 200]: (50^2 + 50^2) / 2.
    // South [150, 250, 50], mean 150: (0^2 + 100^2 + 100^2) / 3.
    expect(result).toEqual([
      { region: 'North', var_rev: 2500 },
      { region: 'South', var_rev: expect.closeTo(6666.666667, 6) },
    ]);
  });

  it('computes stdev aggregate', () => {
    const result = runAggregate(data, {
      aggregate: [{ op: 'stdev', field: 'revenue', as: 'sd_rev' }],
      groupby: ['region'],
    });

    // Square roots of the population variances 2500 and 6666.667.
    expect(result).toEqual([
      { region: 'North', sd_rev: 50 },
      { region: 'South', sd_rev: expect.closeTo(81.649658, 6) },
    ]);
  });

  it('computes distinct aggregate (counts unique raw values)', () => {
    const result = runAggregate(data, {
      aggregate: [{ op: 'distinct', field: 'product', as: 'n_products' }],
      groupby: ['region'],
    });

    expect(result).toEqual([
      { region: 'North', n_products: 2 }, // A, B
      { region: 'South', n_products: 2 }, // A, B (A appears twice but distinct=2)
    ]);
  });

  it('computes q1 and q3 aggregates', () => {
    const result = runAggregate(data, {
      aggregate: [
        { op: 'q1', field: 'revenue', as: 'q1_rev' },
        { op: 'q3', field: 'revenue', as: 'q3_rev' },
      ],
      groupby: ['region'],
    });

    // North [100, 200]: q1 at index 0.25 -> 125, q3 at index 0.75 -> 175.
    // South sorted [50, 150, 250]: q1 at index 0.5 -> 100, q3 at index 1.5 -> 200.
    expect(result).toEqual([
      { region: 'North', q1_rev: 125, q3_rev: 175 },
      { region: 'South', q1_rev: 100, q3_rev: 200 },
    ]);
  });

  it('handles empty data', () => {
    const result = runAggregate([], {
      aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }],
      groupby: ['region'],
    });
    expect(result).toHaveLength(0);
  });
});

it('ignores nonmeasurements in numeric summaries without changing row counts', () => {
  const data = [
    null,
    undefined,
    '',
    ' ',
    false,
    true,
    NaN,
    Infinity,
    -Infinity,
    'bad',
    0,
    ' 20 ',
    -5,
  ].map((value) => ({ value }));
  expect(
    runAggregate(data, {
      groupby: [],
      aggregate: [
        { op: 'sum', field: 'value', as: 'sum' },
        { op: 'mean', field: 'value', as: 'mean' },
        { op: 'count', field: 'value', as: 'count' },
      ],
    }),
  ).toEqual([{ sum: 15, mean: 5, count: 13 }]);
  expect(
    runAggregate(data.slice(0, 10), {
      groupby: [],
      aggregate: [{ op: 'sum', field: 'value', as: 'sum' }],
    }),
  ).toEqual([{ sum: null }]);
});

it('draws each group mean as a bar, skipping a missing value and keeping a measured zero', () => {
  const spec = {
    mark: 'bar',
    data: [
      { region: 'North', revenue: 100 },
      { region: 'North', revenue: 200 },
      { region: 'South', revenue: 90 },
      { region: 'South', revenue: null },
      { region: 'South', revenue: 30 },
      { region: 'East', revenue: 0 },
    ],
    transform: [{ aggregate: [{ op: 'mean', field: 'revenue', as: 'avg' }], groupby: ['region'] }],
    encoding: {
      y: { field: 'region', type: 'nominal' },
      x: { field: 'avg', type: 'quantitative' },
    },
  } as ChartSpec;

  const layout = compileChart(spec, { width: 600, height: 400 });

  // South averages its two measurements (90 + 30) / 2, not three rows with null as zero.
  expect((layout.marks as RectMark[]).map((mark) => [mark.key, mark.aria?.label])).toEqual([
    ['|North', 'North: 150'],
    ['|South', 'South: 60'],
    ['|East', 'East: 0'],
  ]);
});

/** Population and sample spread through the row transforms, including undefined statistics. */
import type { AggregateOp, DataRow, Transform } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { runTransforms } from '../index';

const SPREAD = [
  'variance',
  'variancep',
  'sampleVariance',
  'stdev',
  'stdevp',
  'sampleStdev',
] as const;

/** Every spread statistic of one group, keyed by op. */
function spreadOf(values: unknown[]) {
  const [row] = runTransforms(
    values.map((v) => ({ v })),
    [{ aggregate: SPREAD.map((op) => ({ op, field: 'v', as: op })), groupby: [] }],
  );
  return row;
}

describe('spread statistics', () => {
  it('gives 2500 and 50 for the population of 100 and 200, and 5000 and 70.71 for the sample', () => {
    expect(spreadOf([100, 200])).toEqual({
      variance: 2500,
      variancep: 2500,
      sampleVariance: 5000,
      stdev: 50,
      stdevp: 50,
      sampleStdev: expect.closeTo(70.710678, 6),
    });
  });

  it('gives a singleton 0 as a population and null as a sample, ignoring unusable values', () => {
    const singleton = {
      variance: 0,
      variancep: 0,
      sampleVariance: null,
      stdev: 0,
      stdevp: 0,
      sampleStdev: null,
    };
    expect(spreadOf([7])).toEqual(singleton);
    expect(spreadOf([7, null, '', false, 'n/a', Number.NaN])).toEqual(singleton);
  });

  it('gives null for every statistic of a group without valid values', () => {
    expect(spreadOf([null, 'n/a'])).toEqual(Object.fromEntries(SPREAD.map((op) => [op, null])));
  });

  it('gives exactly 0 for equal sample values whose sum rounds', () => {
    const { sampleVariance, sampleStdev } = spreadOf([0.1, 0.1, 0.1]);
    expect([sampleVariance, sampleStdev]).toEqual([0, 0]);
  });

  it('keeps a small spread around a large offset', () => {
    // 4, 7, 13 and 16 have squared deviations 36, 9, 9 and 36.
    expect(spreadOf([4, 7, 13, 16].map((v) => 1e9 + v))).toEqual({
      variance: 22.5,
      variancep: 22.5,
      sampleVariance: 30,
      stdev: expect.closeTo(4.743416, 6),
      stdevp: expect.closeTo(4.743416, 6),
      sampleStdev: expect.closeTo(5.477226, 6),
    });
  });

  it('keeps the exact bits of the published population results', () => {
    const values = [0.1, 0.7, 1.3, 1e-9, 12345.678, -3.3];
    // Recorded from the variance and stdev reducers before variancep and stdevp existed.
    const before = { variance: 21169681.47404431, stdev: 4601.05221379244 };
    const { variance, variancep, stdev, stdevp } = spreadOf(values);
    expect({ variance, stdev }).toEqual(before);
    expect({ variance: variancep, stdev: stdevp }).toEqual(before);
  });

  it('repeats the group statistic on every joined row', () => {
    const rows = [
      { g: 'A', v: 100 },
      { g: 'B', v: 5 },
      { g: 'A', v: 200 },
    ];
    const joinaggregate = (['variancep', 'sampleVariance'] as const).map((op) => ({
      op,
      field: 'v',
      as: op,
    }));
    expect(runTransforms(rows, [{ joinaggregate, groupby: ['g'] }])).toEqual([
      { g: 'A', v: 100, variancep: 2500, sampleVariance: 5000 },
      { g: 'B', v: 5, variancep: 0, sampleVariance: null },
      { g: 'A', v: 200, variancep: 2500, sampleVariance: 5000 },
    ]);
  });
});

/** Groups with sample variance 50, undefined and exactly 0. */
const groups = [
  { g: 'one', v: 3 },
  { g: 'wide', v: 0 },
  { g: 'wide', v: 10 },
  { g: 'flat', v: 4 },
  { g: 'flat', v: 4 },
];

function summarize(op: AggregateOp, ...steps: Transform[]): DataRow[] {
  return runTransforms(groups, [
    { aggregate: [{ op, field: 'v', as: 's' }], groupby: ['g'] },
    ...steps,
  ]);
}

describe('an undefined sample statistic in later steps', () => {
  it('stays null through arithmetic on either operand, including a chained step', () => {
    const rows = summarize(
      'sampleVariance',
      { calculate: { op: '*', field: 's', value: 2 }, as: 'twice' },
      { calculate: { op: '+', field: 'twice', field2: 's' }, as: 'total' },
    );
    expect(rows).toEqual([
      { g: 'one', s: null, twice: null, total: null },
      { g: 'wide', s: 50, twice: 100, total: 150 },
      { g: 'flat', s: 0, twice: 0, total: 0 },
    ]);
  });

  it('stays null after another group summary, a lag and a fold carry it', () => {
    const doubled: Transform = { calculate: { op: '*', field: 'out', value: 2 }, as: 'twice' };
    const mean = summarize(
      'sampleVariance',
      { joinaggregate: [{ op: 'mean', field: 's', as: 'out' }], groupby: ['g'] },
      doubled,
    );
    expect(mean.map((row) => row.twice)).toEqual([null, 100, 0]);
    const lag = summarize(
      'sampleVariance',
      { window: [{ op: 'lag', field: 's', offset: 0, as: 'out' }], sort: [{ field: 'g' }] },
      doubled,
    );
    expect(lag.map((row) => row.twice)).toEqual([null, 100, 0]);
    const fold = summarize('sampleVariance', { fold: ['s'], as: ['k', 'out'] }, doubled);
    expect(fold.map((row) => row.twice)).toEqual([null, 100, 0]);
  });

  it.each([
    [{ lt: 10 }, ['flat']],
    [{ lte: 0 }, ['flat']],
    [{ gt: -1 }, ['wide', 'flat']],
    [{ gte: 0 }, ['wide', 'flat']],
    [{ range: [0, 60] as [number, number] }, ['wide', 'flat']],
    [{ valid: false }, ['one']],
  ])('is outside the numeric filter %j', (test, kept) => {
    const direct = summarize('sampleVariance', { filter: { field: 's', ...test } });
    expect(direct.map((row) => row.g)).toEqual(kept);
    const nested = summarize('sampleVariance', {
      filter: { and: [{ or: [{ field: 's', ...test }] }, { not: { field: 'g', equal: 'x' } }] },
    });
    expect(nested.map((row) => row.g)).toEqual(kept);
  });

  it.each([
    ['ascending', { flat: 1, wide: 2, one: 3 }],
    ['descending', { wide: 1, flat: 2, one: 3 }],
  ] as const)('ranks last in a window sorted %s', (order, expected) => {
    const rows = summarize('sampleVariance', {
      window: [{ op: 'rank', field: 's', as: 'rank' }],
      sort: [{ field: 's', order }],
    });
    expect(Object.fromEntries(rows.map((row) => [row.g, row.rank]))).toEqual(expected);
  });

  it('gives a window total no value until a defined statistic enters it', () => {
    const window = [
      { op: 'cumsum', field: 's', as: 'running' },
      { op: 'sum', field: 's', as: 'framed' },
    ] as const;
    const step: Transform = { window: [...window], sort: [{ field: 'g', order: 'descending' }] };
    const totals = (rows: DataRow[]) =>
      Object.fromEntries(rows.map((row) => [row.g, [row.running, row.framed]]));
    const firstDefined = summarize('sampleVariance', step);
    expect(totals(firstDefined)).toEqual({ wide: [50, 50], one: [50, 50], flat: [50, 50] });
    const firstUndefined = summarize(
      'sampleVariance',
      { filter: { field: 'g', oneOf: ['one', 'flat'] } },
      step,
    );
    expect(totals(firstUndefined)).toEqual({ one: [null, null], flat: [0, 0] });
    // A missing value in an authored column still totals 0.
    expect(totals(runTransforms([{ g: 'a', s: null }], [step]))).toEqual({ a: [0, 0] });
  });

  it.each([
    [{ field: 's', gte: 10 }, ['flat']],
    [
      {
        or: [
          { field: 's', gte: 10 },
          { field: 'g', equal: 'x' },
        ],
      },
      ['flat'],
    ],
    [
      {
        and: [
          { field: 's', gte: 10 },
          { field: 's', lt: 100 },
        ],
      },
      ['flat'],
    ],
    [{ not: { field: 's', gte: 10 } }, ['wide']],
    [{ field: 's', valid: true }, ['one']],
    [{ field: 'g', equal: 'one' }, ['wide', 'flat']],
  ])('stays outside the negation of %j', (test, kept) => {
    const rows = summarize('sampleVariance', { filter: { not: test as never } });
    expect(rows.map((row) => row.g)).toEqual(kept);
  });

  it('stays null when a group key, a bin or a second operand carries it', () => {
    const twice: Transform = { calculate: { op: '*', field: 'out', value: 2 }, as: 'twice' };
    const values = (...steps: Transform[]) =>
      Object.fromEntries(
        summarize('sampleVariance', ...steps).map((row) => [row.g ?? row.s, row.twice]),
      );
    expect(
      summarize(
        'sampleVariance',
        { aggregate: [{ op: 'count', field: 'g', as: 'n' }], groupby: ['s'] },
        { calculate: { op: '*', field: 's', value: 2 }, as: 'twice' },
      ).map((row) => row.twice),
    ).toEqual([null, 100, 0]);
    expect(values({ bin: { step: 10 }, field: 's', as: 'out' }, twice).one).toBeNull();
    expect(
      values(
        { calculate: { op: '*', field: 'n', value: 1 }, as: 'n' },
        { calculate: { op: '-', field: 'n', field2: 's' }, as: 'twice' },
      ).one,
    ).toBeNull();
  });

  it('leaves nulls from other columns and reused names reading as before', () => {
    const rows = runTransforms(
      [
        { g: 'A', v: 1, other: null },
        { g: 'A', v: 3, other: 5 },
      ],
      [
        { joinaggregate: [{ op: 'sampleVariance', field: 'v', as: 's' }], groupby: ['g'] },
        { calculate: { op: '+', field: 'other', value: 1 }, as: 'next' },
        { joinaggregate: [{ op: 'max', field: 'other', as: 's' }], groupby: ['v'] },
        { calculate: { op: '+', field: 's', value: 1 }, as: 'reused' },
      ],
    );
    expect(rows).toEqual([
      { g: 'A', v: 1, other: null, s: null, next: 1, reused: 1 },
      { g: 'A', v: 3, other: 5, s: 5, next: 6, reused: 6 },
    ]);
  });
});

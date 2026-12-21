/** Column visibility and type evidence across transform boundaries. */
import type { DataRow, Transform } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { transformedColumns, transformedFieldType } from '../columns';
import { runTransforms } from '../index';

const data = [
  { name: 'A', amount: 3, date: '2025-01-01' },
  { name: 'A', amount: 7, date: '2025-01-02' },
];
const source = { name: 'nominal', amount: 'quantitative', date: 'temporal' };
const q = 'quantitative';

it.each<{ step: Transform; expected: Record<string, string> }>([
  { step: { filter: { field: 'amount', gt: 2 } }, expected: source },
  { step: { downsample: { x: 'date', y: ['amount'], points: 3 } }, expected: source },
  {
    step: { calculate: { op: 'abs', field: 'amount' }, as: 'date' },
    expected: { ...source, date: q },
  },
  { step: { bin: true, field: 'amount', as: ['lo', 'hi'] }, expected: { ...source, lo: q, hi: q } },
  { step: { timeUnit: 'year', field: 'date', as: 'year' }, expected: { ...source, year: q } },
  {
    step: { timeUnit: 'yearweek', field: 'date', as: 'week' },
    expected: { ...source, week: 'nominal' },
  },
  {
    step: { timeUnit: 'yearquarter', output: 'start', field: 'date', as: 'start' },
    expected: { ...source, start: 'temporal' },
  },
  {
    step: {
      window: [
        { op: 'lag', field: 'date', as: 'prior' },
        { op: 'rank', field: 'amount', as: 'rank' },
      ],
      sort: [{ field: 'date' }],
    },
    expected: { ...source, prior: 'temporal', rank: q },
  },
  {
    step: { joinaggregate: [{ op: 'sum', field: 'amount', as: 'total' }], groupby: ['name'] },
    expected: { ...source, total: q },
  },
  {
    step: { aggregate: [{ op: 'count', field: 'amount', as: 'n' }], groupby: ['name'] },
    expected: { name: 'nominal', n: q },
  },
  {
    step: { density: 'amount', groupby: ['name'] },
    expected: { name: 'nominal', value: q, density: q },
  },
  {
    step: { fold: ['amount'] },
    expected: { name: 'nominal', date: 'temporal', key: 'nominal', value: q },
  },
])('predicts the executor columns for $step', ({ step, expected }) => {
  const before = structuredClone({ data, step });
  const columns = transformedColumns(data, [step]);
  expect(Object.fromEntries([...columns].map(([field, column]) => [field, column.type]))).toEqual(
    expected,
  );
  expect(Object.keys(runTransforms(data, [step])[0]).sort()).toEqual(Object.keys(expected).sort());
  expect({ data, step }).toEqual(before);
});

it('retains earlier alias types through empty results and removes folded inputs', () => {
  const pipeline: Transform[] = [
    { filter: { field: 'amount', gt: 100 } },
    { bin: true, field: 'amount', as: 'lo' },
    { fold: ['lo', 'amount'], as: ['key', 'reading'] },
    { window: [{ op: 'lead', field: 'reading', as: 'next' }], sort: [{ field: 'date' }] },
  ];
  expect(
    ['lo', 'amount', 'date', 'reading', 'next'].map((field) =>
      transformedFieldType(data, pipeline, field),
    ),
  ).toEqual([undefined, undefined, 'temporal', q, q]);
});

it('uses own column names including inherited object method names', () => {
  const row: DataRow = Object.create({ other: 1 });
  Object.assign(row, { toString: 'value' });
  expect([...transformedColumns([row], []).keys()]).toEqual(['toString']);
});

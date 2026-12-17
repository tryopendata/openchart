/** A malformed branch must never turn a recognized field into a proposed deletion. */
import { expect, it } from 'vitest';
import fixtures from '../../../../../../scripts/verification/inputs.json';
import { checkChart } from '../index';

const bar = fixtures.find(({ id }) => id === 'comparison/bar-basic')!.spec;
const encoding = 'encoding' in bar ? bar.encoding : undefined;
const conditional = (condition: unknown) =>
  checkChart({ ...bar, encoding: { ...encoding, color: { condition, value: 'blue' } } });

it.each([
  { condition: null, path: '/encoding/color/condition' },
  {
    condition: { test: { field: 42, equal: 'Canada' }, value: 'red' },
    path: '/encoding/color/condition/test/field',
  },
])('keeps invalid conditional paint at $path for review', ({ condition, path }) => {
  const report = conditional(condition);
  expect({ paths: report.errors.map((error) => error.path), unknown: report.unknownPaths }).toEqual(
    {
      paths: [path],
      unknown: [],
    },
  );
});

it('checks the last row in a dense data wrapper and retains its original index', () => {
  const rows = Array.from({ length: 1000 }, () => ({ country: 'Canada', population: 1 }));
  const report = checkChart({ ...bar, data: { values: [...rows, null] } });
  expect(report.errors.map(({ code, path }) => [code, path])).toEqual([
    ['INVALID_TYPE', '/data/values/1000'],
  ]);
  expect(report.unknownPaths).toEqual([]);
});

it('never proposes deleting a broken condition alongside an unrelated typo', () => {
  const report = checkChart({
    ...bar,
    encoding: { ...encoding, color: { condition: null, value: 'blue', typo: true } },
  });
  expect(report.unknownPaths).toEqual([]);
  expect(report.errors.map((error) => error.path).sort()).toEqual([
    '/encoding/color/condition',
    '/encoding/color/typo',
  ]);
});

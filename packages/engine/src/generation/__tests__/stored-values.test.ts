/** Filter values that name a row value in a form the engine's comparison would miss. */
import type { DataRow, FieldType } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { prepareChartGeneration } from '../index';

/** Decode a sales chart of `stored` values of `key`, filtered by one condition on `key`. */
function decode(stored: unknown[], condition: object, type: FieldType = 'nominal') {
  const generation = prepareChartGeneration({
    fields: [
      { name: 'store', type: 'nominal' },
      { name: 'key', type },
      { name: 'sales', type: 'quantitative' },
    ],
    marks: ['bar'],
  });
  if (!generation.ok) throw new Error(JSON.stringify(generation.errors));
  const chart = {
    mark: 'bar',
    title: '',
    x: { role: 'category', field: 'store', axis: 'default' },
    y: { role: 'value', field: 'sales', aggregate: 'sum', axis: 'default', stack: 'unset' },
    color: { split: 'none' },
    filter: [{ ...condition, field: 'key', parent: 'root' }],
  };
  const rows = stored.map((key, index) => ({ store: `S${index}`, key, sales: 10 })) as DataRow[];
  return generation.value.decode({ chart }, rows);
}

const equal = (value: string | boolean) => ({ op: 'equal', value });
const midnight = Date.UTC(2024, 0, 1);

describe('a filter value stored in another form', () => {
  it.each<[string, unknown[], FieldType, string | boolean, string, string]>([
    [
      'text for a boolean',
      [true, false],
      'nominal',
      'true',
      'No row holds "true" in "key". The rows store it as the boolean true.',
      'Use true.',
    ],
    [
      'a boolean for text',
      ['no', 'TRUE'],
      'nominal',
      true,
      'No row holds true in "key". The rows store it as the text "TRUE".',
      'Use "TRUE".',
    ],
    [
      'text for 0 and 1',
      [0, 1],
      'nominal',
      'false',
      'No row holds "false" in "key". The rows store it as the number 0.',
      'Use false.',
    ],
    [
      'a date for a Date at midnight UTC',
      [new Date(midnight)],
      'temporal',
      '2024-01-01',
      'No row holds "2024-01-01" in "key". The rows store it as a Date object.',
      'The compact format cannot write a Date object. Store the dates as text such as "2024-01-01" in the rows.',
    ],
    [
      'a date for a Date at local midnight',
      [new Date(2024, 0, 1)],
      'temporal',
      '2024-01-01',
      'No row holds "2024-01-01" in "key". The rows store it as a Date object.',
      'The compact format cannot write a Date object. Store the dates as text such as "2024-01-01" in the rows.',
    ],
    [
      'a date for epoch milliseconds',
      [midnight],
      'temporal',
      '2024-01-01',
      'No row holds "2024-01-01" in "key". The rows store it as a number of milliseconds since 1970.',
      `Use "${midnight}".`,
    ],
    [
      'a date for a full timestamp',
      ['2024-01-01T00:00:00Z'],
      'temporal',
      '2024-01-01',
      'No row holds "2024-01-01" in "key". The rows store it as the text "2024-01-01T00:00:00Z".',
      'Use "2024-01-01T00:00:00Z".',
    ],
    [
      'an ISO date for a written one',
      ['Jan 1, 2024'],
      'temporal',
      '2024-01-01',
      'No row holds "2024-01-01" in "key". The rows store it as the text "Jan 1, 2024".',
      'Use "Jan 1, 2024".',
    ],
  ])('reports %s', (_name, stored, type, value, message, suggestion) => {
    expect(decode(stored, equal(value), type)).toEqual({
      ok: false,
      errors: [{ code: 'INVALID_VALUE', path: '/chart/filter/0/value', message, suggestion }],
    });
  });

  it('points at the one list entry that misses', () => {
    const result = decode([true, false], { op: 'oneOf', values: [false, 'true'] });
    expect(result).toMatchObject({ errors: [{ path: '/chart/filter/0/values/1' }] });
    expect('errors' in result && result.errors).toHaveLength(1);
  });

  it.each<[string, unknown[], string | boolean, number]>([
    ['the stored value', [true, false], true, 1],
    ['a value no row has', [true, true], false, 0],
    ['text that no conversion links to a row', ['Shop 1', 'Shop 2'], 'Store 1', 0],
    ['a value another row spells differently', ['true', true], 'true', 1],
    ['digits, which the engine compares with numbers', [181, 7], '181', 1],
    ['true, which the engine compares with 1', [1, 0], true, 1],
  ])('allows %s', (_name, stored, value, kept) => {
    const result = decode(stored, equal(value));
    if (!result.ok || result.value.kind !== 'chart') throw new Error(JSON.stringify(result));
    const table = compileChart(result.value.spec, { width: 640, height: 400 }).a11y;
    expect(table.dataTableFallback.slice(1)).toHaveLength(kept);
  });

  it.each([
    ['true and false as text', ['true', 'false'], 'nominal', true],
    ['epoch milliseconds', [midnight, 0], 'temporal', '2024-01-01'],
  ] as const)('suggests a value that keeps the row for %s', (_name, stored, type, value) => {
    const failed = decode([...stored], equal(value), type);
    const written = 'errors' in failed ? failed.errors[0].suggestion.match(/^Use (.*)\.$/) : null;
    const repaired = decode([...stored], equal(JSON.parse(written?.[1] ?? 'null')), type);
    if (!repaired.ok || repaired.value.kind !== 'chart') throw new Error(JSON.stringify(repaired));
    const table = compileChart(repaired.value.spec, { width: 640, height: 400 }).a11y;
    expect(table.dataTableFallback).toEqual([
      ['store', 'Sum of sales'],
      ['S0', 10],
    ]);
  });
});

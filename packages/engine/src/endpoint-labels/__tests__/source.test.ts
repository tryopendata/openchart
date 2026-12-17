import { describe, expect, it } from 'vitest';
import type { NormalizedChartSpec } from '../../compiler/types';
import { createEndpointRowsLookup, endpointSourceRows } from '../source';

function input(data: Record<string, unknown>[]): NormalizedChartSpec {
  return {
    markType: 'area',
    data,
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
      color: { field: 'series', type: 'nominal' },
    },
  } as NormalizedChartSpec;
}

describe('endpoint source rows agree with compiled stack presence', () => {
  it('uses the area pivot key for equal dates represented by distinct objects', () => {
    const rows = endpointSourceRows(
      input([
        { date: new Date('2020-01-01'), value: 5, series: 'A' },
        { date: new Date('2020-01-01'), value: 10, series: 'B' },
        { date: new Date('2021-01-01'), value: 0.17, series: 'A' },
        { date: new Date('2021-01-01'), value: null, series: 'B' },
      ]),
    );
    expect(rows.get('A')?.map((row) => row.value)).toEqual([5]);
    expect(rows.get('B')?.map((row) => row.value)).toEqual([10]);
  });
  it('does not reserve endpoint strings for invalid or missing x observations', () => {
    const rows = endpointSourceRows(
      input([
        { date: '2020-01-01', value: 5, series: 'A' },
        { date: new Date('invalid'), value: 100000, series: 'A' },
        { date: 'invalid', value: 200000, series: 'A' },
        { date: null, value: 300000, series: 'A' },
      ]),
    );
    expect(rows.get('A')?.map((row) => row.value)).toEqual([5]);
  });
});

describe('endpoint row lookup for one layout plan', () => {
  const observed = [
    { date: '2020-01-01', value: 1, series: 'A' },
    { date: '2021-01-01', value: 2, series: 'A' },
    { date: '2020-01-01', value: 3, series: 'B' },
    { date: '2021-01-01', value: 4, series: 'B' },
  ];
  const valuesBySeries = (groups: ReadonlyMap<string, readonly Record<string, unknown>[]>) =>
    Object.fromEntries(Array.from(groups, ([name, rows]) => [name, rows.map((row) => row.value)]));

  it('serves every fit attempt the groups it prepared for the same input', () => {
    const rowsFor = createEndpointRowsLookup();
    const spec = input(observed);
    const first = rowsFor(spec);
    expect(valuesBySeries(first)).toEqual({ A: [1, 2], B: [3, 4] });
    expect(rowsFor(spec)).toBe(first);
  });

  it.each([
    ['a highlight', (spec: NormalizedChartSpec) => ({ ...spec, highlight: ['B'] }), { B: [3, 4] }],
    [
      'other data',
      (spec: NormalizedChartSpec) => ({ ...spec, data: observed.slice(0, 3) }),
      { A: [1, 2], B: [3] },
    ],
    [
      "a sequence frame's rows",
      (spec: NormalizedChartSpec) => ({ ...spec, endpointRows: [observed[0], observed[2]] }),
      { A: [1], B: [3] },
    ],
  ])('prepares %s afresh', (_change, change, expected) => {
    const rowsFor = createEndpointRowsLookup();
    const spec = input(observed);
    rowsFor(spec);
    expect(valuesBySeries(rowsFor(change(spec)))).toEqual(expected);
  });

  it('prepares again when the same spec object carries a different data array', () => {
    const rowsFor = createEndpointRowsLookup();
    const spec = input(observed);
    rowsFor(spec);
    // Normalized specs are not mutated in place; this guards the key if one ever is.
    spec.data = observed.slice(2);
    expect(valuesBySeries(rowsFor(spec))).toEqual({ B: [3, 4] });
  });
});

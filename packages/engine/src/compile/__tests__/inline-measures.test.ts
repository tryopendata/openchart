/** Positional aggregates as seen by chart authors and tooltip readers. */
import { expect, it } from 'vitest';
import { reservedFields } from '../../compiler/generated-fields';
import { validateMeasures } from '../../compiler/measure-plan';
import type { ValidationError } from '../../compiler/types';
import { compileChart, validateSpec } from '../../index';
import { expandInlineMeasures } from '../inline-measures';
import { expandSpecSugar } from '../spec-sugar';

const options = { width: 660, height: 420 };
const data = [2, 2, 8, null].map((v) => ({ cat: 'A', v }));
const category = { field: 'cat', type: 'nominal' };
const total = { field: 'v', type: 'quantitative', aggregate: 'sum' };

it.each([
  ['sum', 48],
  ['count', 7],
  ['distinct', 6],
  ['mean', 8],
  ['median', 6.5],
  ['min', 1],
  ['max', 16],
  ['q1', 2.5],
  ['q3', 14.25],
  ['variance', 230 / 6],
  ['stdev', Math.sqrt(230 / 6)],
] as const)('computes %s over the observations including a null', (aggregate, value) => {
  const encoding = { x: category, y: { field: 'v', aggregate } };
  const observations = [1, 2, 4, 9, 16, 16, null].map((v) => ({ cat: 'A', v }));
  const layout = compileChart({ mark: 'bar', data: observations, encoding }, options);
  const field = aggregate === 'count' ? '__count' : `__${aggregate}_v`;
  expect(layout.marks.map((m) => m.type === 'rect' && m.data)).toEqual([
    { cat: 'A', [field]: value },
  ]);
});

it('keeps both summaries in each panel and preserves author data', () => {
  const spec = {
    mark: 'point',
    data: [
      { panel: 'East', team: 'red', v: 2 },
      { panel: 'East', team: 'red', v: 8 },
      { panel: 'East', team: 'red', v: null },
      { panel: 'East', team: 'blue', v: 3 },
      { panel: 'West', team: 'red', v: 7 },
    ],
    encoding: {
      x: total,
      y: { ...total, aggregate: 'mean' },
      detail: { field: 'team', type: 'nominal' },
      facet: { field: 'panel', type: 'nominal' },
    },
  };
  const before = structuredClone(spec);
  const layout = compileChart(spec, options);
  expect(
    layout.facet?.panels.map((p) => [p.key, p.marks.map((m) => m.type === 'point' && m.data)]),
  ).toEqual([
    [
      'East',
      [
        { panel: 'East', team: 'red', __sum_v: 10, __mean_v: 5 },
        { panel: 'East', team: 'blue', __sum_v: 3, __mean_v: 3 },
      ],
    ],
    ['West', [{ panel: 'West', team: 'red', __sum_v: 7, __mean_v: 7 }]],
  ]);
  expect(spec).toEqual(before);
});

it('deduplicates identical measures while preserving distinct labels and formats', () => {
  const spec = {
    mark: 'point',
    data,
    encoding: {
      x: { ...total, axis: { title: 'Sales', format: '$,.0f' } },
      y: { ...total, title: 'Revenue' },
      tooltip: { ...total, format: '$,.2f' },
    },
  };
  const expanded = expandSpecSugar(spec, []);
  expect(expanded.transform).toEqual([
    { aggregate: [{ op: 'sum', field: 'v', as: '__sum_v' }], groupby: [] },
  ]);
  expect(expanded.encoding).toEqual({
    x: {
      field: '__sum_v',
      type: 'quantitative',
      title: 'Sales',
      axis: { title: 'Sales', format: '$,.0f' },
    },
    y: { field: '__sum_v', type: 'quantitative', title: 'Revenue' },
    tooltip: { field: '__sum_v', type: 'quantitative', title: 'Sum of v', format: '$,.2f' },
  });
  const layout = compileChart(spec, options);
  expect(
    [...layout.tooltipDescriptors.values()].map((t) => t.fields.map((f) => [f.label, f.value])),
  ).toEqual([[['Sum of v', '$12.00']]]);
});

it('rewrites only matching tooltip measures, using the first free alias after source and transform names', () => {
  const spec = {
    mark: 'bar',
    data: data.map((row) => ({ ...row, __count: 42 })),
    transform: [{ calculate: { op: '*', field: 'v', value: 2 }, as: '__count_1' }],
    encoding: {
      x: category,
      y: { ...total, aggregate: 'count' },
      tooltip: [category, { ...total, aggregate: 'count', title: 'Orders', format: '.1f' }],
    },
  };
  const before = structuredClone(spec);
  const layout = compileChart(spec, options);
  expect(layout.marks.map((m) => m.type === 'rect' && m.data)).toEqual([
    { cat: 'A', __count_2: 4 },
  ]);
  expect([...layout.tooltipDescriptors.values()].map((t) => [t.title, t.fields])).toEqual([
    [
      'A',
      [
        {
          label: 'cat',
          value: 'A',
          role: 'x',
          source: { channel: 'tooltip', tooltipIndex: 0, field: 'cat' },
        },
        {
          label: 'Orders',
          value: '4.0',
          role: 'value',
          source: { channel: 'tooltip', tooltipIndex: 1, field: '__count_2' },
        },
      ],
    ],
  ]);
  expect(spec).toEqual(before);
});

it('retains both histogram edges and counts rows when the source owns __count', () => {
  const spec = {
    mark: 'histogram',
    data: [1, 2, 7].map((amount) => ({ amount, __count: 99 })),
    encoding: { x: { field: 'amount', type: 'quantitative', bin: { step: 5, extent: [0, 10] } } },
  };
  const layout = compileChart(spec, options);
  expect(layout.marks.map((m) => m.type === 'rect' && m.data)).toEqual([
    { bin_amount: 0, bin_amount_end: 5, __count_1: 2 },
    { bin_amount: 5, bin_amount_end: 10, __count_1: 1 },
  ]);
});

it('preserves positional row counts on stemmed dots', () => {
  const layout = compileChart(
    { mark: 'circle', data, encoding: { x: { aggregate: 'count' }, y: category } },
    options,
  );
  expect(layout.marks.map((m) => [m.type, m.aria?.label])).toEqual([
    ['rect', 'Stem for A'],
    ['point', 'A: 4'],
  ]);
  expect(
    [...layout.tooltipDescriptors.values()].map((t) => t.fields.map((f) => [f.label, f.value])),
  ).toEqual([[['Count', '4']], [['Count', '4']]]);
});

it('groups a line at each position within the visible dash series', () => {
  const spec = {
    mark: 'line',
    data: [
      { day: 'M', team: 'red', v: 2 },
      { day: 'M', team: 'red', v: 8 },
      { day: 'T', team: 'red', v: 3 },
      { day: 'M', team: 'blue', v: 5 },
      { day: 'T', team: 'blue', v: 7 },
    ],
    encoding: {
      x: { field: 'day', type: 'ordinal' },
      y: total,
      strokeDash: { field: 'team', type: 'nominal' },
    },
  };
  expect(compileChart(spec, options).marks.map((m) => m.type === 'line' && m.data)).toEqual([
    [
      { day: 'M', team: 'red', __sum_v: 10 },
      { day: 'T', team: 'red', __sum_v: 3 },
    ],
    [
      { day: 'M', team: 'blue', __sum_v: 5 },
      { day: 'T', team: 'blue', __sum_v: 7 },
    ],
  ]);
});

it.each([
  [{ ...total, bin: true }, 'aggregate'],
  [{ ...total, timeUnit: 'month' }, 'aggregate'],
  [{ ...total, type: 'ordinal' }, 'type'],
  [{ aggregate: 'count', field: 'missing' }, 'field'],
  [{ aggregate: 'sum' }, 'field'],
  [{ ...total, aggregate: 'unknown' }, 'aggregate'],
  [{ ...total, aggregate: 42 }, 'aggregate'],
  [{ ...total, aggregate: '' }, 'aggregate'],
] as const)('rejects an invalid measure %j at its author', (y, property) => {
  const spec = { mark: 'bar', data, encoding: { x: category, y } };
  const path = `/encoding/y/${property}`;
  expect(validateSpec(spec).errors.map((e) => e.path)).toEqual([path]);
  expect(() => compileChart(spec, options)).toThrow(path);
});

it('distinguishes named and fieldless counts and maps both tooltip references', () => {
  const x = { aggregate: 'count' };
  const y = { aggregate: 'count', field: 'v' };
  const spec = { mark: 'point', data, encoding: { x, y, tooltip: [y, x] } };
  const errors: ValidationError[] = [];
  validateMeasures(spec, errors);
  expect(errors).toEqual([]);
  const expanded = expandInlineMeasures(spec, reservedFields(data, []));
  expect(expanded.transform).toEqual([
    {
      aggregate: [
        { op: 'count', field: '__count', as: '__count' },
        { op: 'count', field: 'v', as: '__count_1' },
      ],
      groupby: [],
    },
  ]);
  const rows = { field: '__count', type: 'quantitative', title: 'Count' };
  const named = { field: '__count_1', type: 'quantitative', title: 'Count of v' };
  expect(expanded.encoding).toEqual({ x: rows, y: named, tooltip: [named, rows] });
});

it('uses the requested per-bin measure in place of a histogram count', () => {
  const spec = {
    mark: 'histogram',
    data: [
      { amount: 1, v: 2 },
      { amount: 2, v: 8 },
      { amount: 7, v: 3 },
    ],
    encoding: {
      x: { field: 'amount', type: 'quantitative', bin: { step: 5, extent: [0, 10] } },
      y: total,
    },
  };
  expect(compileChart(spec, options).marks.map((m) => m.type === 'rect' && m.data)).toEqual([
    { bin_amount: 0, bin_amount_end: 5, __sum_v: 10 },
    { bin_amount: 5, bin_amount_end: 10, __sum_v: 3 },
  ]);
});

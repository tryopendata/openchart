/** Public composition recommendations must describe usable, compilable figures. */
import type { DataRow, DesignQuestion } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import {
  compileChart,
  type RecommendationRoles,
  recommendCompositions,
  validateSpec,
} from '../../index';

const data = [
  { x: 1, y: 2, name: 'A', date: '2025-01-01', group: 'East' },
  { x: 2, y: 3, name: 'B', date: '2025-01-02', group: 'East' },
  { x: 4, y: 5, name: 'C', date: '2025-01-01', group: 'West' },
  { x: 8, y: 7, name: 'D', date: '2025-01-02', group: 'West' },
];
const comparison = { measure: 'x', category: 'name' };
const change = { measure: 'x', time: 'date', series: 'group' };

it.for([
  'trend',
  '',
  'constructor',
  '__proto__',
  'toString',
  null,
  ['comparison'],
  {},
])('lists available questions for %s', (question) => {
  expect(recommendCompositions(data, question as DesignQuestion, comparison)).toEqual({
    recommendations: [],
    missingRoles: ['question'],
    explanation:
      'Choose a question from comparison, change, distribution, composition, geography, relationships.',
  });
});

it.for([
  undefined,
  null,
  'rows',
  {},
  [],
  [null],
  [data[0], []],
  [data[0], 1],
  Array(2),
])('requests observations for malformed data %#', (rows) => {
  expect(recommendCompositions(rows as DataRow[], 'comparison', comparison)).toEqual({
    recommendations: [],
    missingRoles: ['data'],
    explanation: 'Add observations before choosing a composition.',
  });
});

it.for([
  undefined,
  null,
  1,
  'name',
  [],
  Object.create(comparison),
])('requests explicit fields for malformed or inherited roles %#', (roles) => {
  expect(recommendCompositions(data, 'comparison', roles)).toEqual({
    recommendations: [],
    missingRoles: ['measure', 'category'],
  });
});

it.each([
  { roles: { measure: ['x'], category: ' ' }, missingRoles: ['measure', 'category'] },
  { roles: { ...comparison, measure: 'toString' }, missingRoles: ['measure'] },
  { roles: { ...comparison, series: null }, missingRoles: ['series'] },
  { roles: { ...comparison, series: '' }, missingRoles: ['series'] },
  { roles: { ...comparison, series: 1 }, missingRoles: ['series'] },
  {
    roles: { ...comparison, series: 'absent', time: 'when', secondMeasure: 'other' },
    missingRoles: ['series', 'time', 'secondMeasure'],
  },
  {
    roles: { measure: 'x', category: 'missing', group: 'name' },
    missingRoles: ['category', 'group'],
  },
  { roles: { ...comparison, ['__proto__']: 'name' }, missingRoles: ['__proto__'] },
])('reports invalid required and supplied fields %# $missingRoles', ({ roles, missingRoles }) => {
  expect(recommendCompositions(data, 'comparison', roles as RecommendationRoles)).toEqual({
    recommendations: [],
    missingRoles,
  });
});

it.each([
  { question: 'change', roles: change, invalid: { group: 1n }, missing: 'series' },
  { question: 'comparison', roles: comparison, invalid: { name: {} }, missing: 'category' },
] as const)('rejects unreadable $missing values', ({ question, roles, invalid, missing }) => {
  expect(recommendCompositions([{ ...data[0], ...invalid }], question, roles)).toEqual({
    recommendations: [],
    missingRoles: [missing],
  });
});

it.for([
  [{ name: 'A' }, data[1]],
  [data[1], { name: 'A' }],
  [data[1], Object.assign(Object.create({ x: 3 }), { name: 'A' })],
])('requests a measure absent from a row regardless of order %#', (rows) => {
  expect(recommendCompositions(rows, 'comparison', comparison)).toEqual({
    recommendations: [],
    missingRoles: ['measure'],
  });
});

it('accepts explicit gaps when the remaining observations have a measure', () => {
  const rows = [{ x: null, name: 'A' }, data[1]];
  const { recommendations, missingRoles } = recommendCompositions(rows, 'comparison', comparison);
  expect(missingRoles).toEqual([]);
  expect(
    recommendations.map(({ id, spec }) => {
      expect(validateSpec(spec)).toEqual({ valid: true, normalized: spec, errors: [] });
      const layout = compileChart(spec, { width: 640, height: 400 });
      return [id, layout.marks.map((mark) => mark.data)];
    }),
  ).toEqual([
    ['bars', [data[1]]],
    ['dots', [data[1]]],
  ]);
});

it('rejects non-date values without coercing nested objects', () => {
  expect(
    recommendCompositions([{ ...data[0], date: { toString: null } }], 'change', change),
  ).toEqual({
    recommendations: [],
    missingRoles: ['valid date'],
    explanation: 'Correct missing or invalid dates before connecting observations.',
  });
});

it('checks an optional second measure even when the chart uses only one', () => {
  expect(
    recommendCompositions(data, 'comparison', { ...comparison, secondMeasure: 'group' }),
  ).toEqual({
    recommendations: [],
    missingRoles: ['numeric measure'],
    explanation: 'Correct the type or values of “group” in Data before using it as a measure.',
  });
});

it('checks supplied dates before requesting a geographic join', () => {
  expect(recommendCompositions(data, 'geography', { ...comparison, time: 'name' })).toEqual({
    recommendations: [],
    missingRoles: ['valid date'],
    explanation: 'Correct missing or invalid dates before connecting observations.',
  });
});

it('ignores an inherited series when checking dates for duplicates', () => {
  const roles = Object.assign(Object.create({ series: 'group' }), { measure: 'x', time: 'date' });
  expect(recommendCompositions(data, 'change', roles)).toEqual({
    recommendations: [],
    missingRoles: ['unique date per series'],
    explanation: 'Repeated dates need a series field or an explicit aggregation decision.',
  });
});

it('requests a join before recommending a map', () => {
  expect(recommendCompositions(data, 'geography', comparison)).toEqual({
    recommendations: [],
    missingRoles: ['geographic features and join key'],
    explanation: 'Choose a geography and explicit join before creating a map.',
  });
});

const bars = { id: 'bars', mark: 'rect', rows: data };
const dots = { id: 'dots', mark: 'point', rows: data };
const lines = [data.slice(0, 2), data.slice(2)];
it.each([
  { question: 'comparison', roles: comparison, expected: [bars, dots] },
  {
    question: 'composition',
    roles: comparison,
    expected: [bars, dots, { id: 'shares', mark: 'arc', rows: [...data].reverse() }],
  },
  {
    question: 'change',
    roles: change,
    expected: [
      { id: 'trend', mark: 'line', rows: lines },
      { id: 'small-multiples', mark: 'line', rows: lines, facet: 'group' },
    ],
  },
  {
    question: 'distribution',
    roles: { measure: 'x' },
    expected: [
      {
        id: 'distribution',
        mark: 'rect',
        rows: [1, 2, 4, 8].map((x) => ({ bin_x: x, bin_x_end: x + 0.2, __count: 1 })),
      },
    ],
  },
  {
    question: 'relationships',
    roles: { measure: 'x', secondMeasure: 'y', series: 'group' },
    expected: [{ id: 'relationship', mark: 'point', rows: data }],
  },
] as const)('validates and lays out every $question suggestion', ({
  question,
  roles,
  expected,
}) => {
  const { recommendations, missingRoles } = recommendCompositions(data, question, roles);
  expect(missingRoles).toEqual([]);
  const figures = recommendations.map(({ id, spec }) => {
    expect(validateSpec(spec)).toEqual({ valid: true, normalized: spec, errors: [] });
    const layout = compileChart(spec, { width: 640, height: 400 });
    const marks = layout.marks.filter((m) => id !== 'relationship' || m.type === 'point');
    return {
      id,
      mark: marks[0]?.type,
      rows: marks.map((m) => m.data),
      facet: layout.facet?.facetField,
    };
  });
  expect(figures).toEqual(expected);
});

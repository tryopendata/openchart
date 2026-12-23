/**
 * Table columns written with an encoding's `field` and `title` get a repair at the authored
 * pointer that carries the whole corrected column. Validation, both compilers and the published
 * JSON Schema agree on what is accepted.
 */
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { compileTable, validateSpec } from '../../../index';
import { compile } from '../../index';
import type { ValidationError } from '../../types';

const schema = JSON.parse(
  readFileSync(new URL('../../../../../core/schema/table.schema.json', import.meta.url), 'utf8'),
);
const matchesSchema = new Ajv({ strict: false }).compile(schema);

const FIELD = 'Table columns use "key", not "field". The key names a property of each data row.';
const TITLE =
  'Table columns use "label", not "title". The label is the header text and defaults to the key.';
const BOTH_KEYS = 'Table columns use "key", not "field". This column sets both.';
const BOTH_LABELS = 'Table columns use "label", not "title". This column sets both.';

function table(columns: unknown, data: unknown = [{ revenue: 42, cost: 7 }]) {
  return { type: 'table', data, columns };
}

function repair(path: string, message: string, suggestion: string): ValidationError {
  return { code: 'INVALID_VALUE', path, message, suggestion };
}

function thrown(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return (error as { errors?: unknown }).errors;
  }
  return 'accepted';
}

/** What every entry point reports, after checking that they agree with each other. */
function reported(spec: Record<string, unknown>): ValidationError[] {
  const { errors } = validateSpec(spec);
  const expected = errors.length ? errors : 'accepted';
  expect(thrown(() => compileTable(spec, { width: 600, height: 300 }))).toEqual(expected);
  expect(thrown(() => compile(spec as never))).toEqual(expected);
  expect(matchesSchema(spec)).toBe(errors.length === 0);
  return errors;
}

/** The first JSON object in a suggestion, which is the column to paste. */
function pasted(suggestion: string | undefined): Record<string, unknown> {
  const text = suggestion ?? '';
  const start = text.indexOf('{');
  for (let end = text.indexOf('}', start); end !== -1; end = text.indexOf('}', end + 1)) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      // A nested object closed first; keep looking for the outer brace.
    }
  }
  throw new Error(`No column in: ${text}`);
}

const cases: [string, unknown[], ValidationError[]][] = [
  [
    'both chart names',
    [{ field: 'revenue', title: 'Sales' }],
    [
      repair('/columns/0/field', FIELD, 'Write the column as {"key":"revenue","label":"Sales"}.'),
      repair('/columns/0/title', TITLE, 'Write the column as {"key":"revenue","label":"Sales"}.'),
    ],
  ],
  [
    'field without a label',
    [{ field: 'revenue' }],
    [repair('/columns/0/field', FIELD, 'Write the column as {"key":"revenue"}.')],
  ],
  [
    'field with label',
    [{ field: 'revenue', label: 'Sales' }],
    [repair('/columns/0/field', FIELD, 'Write the column as {"key":"revenue","label":"Sales"}.')],
  ],
  [
    'key with title, keeping the other settings',
    [{ key: 'cost' }, { key: 'revenue', title: 'Sales', format: '$,.0f', bar: { color: '#111' } }],
    [
      repair(
        '/columns/1/title',
        TITLE,
        'Write the column as {"key":"revenue","label":"Sales","format":"$,.0f","bar":{"color":"#111"}}.',
      ),
    ],
  ],
  [
    'both spellings of each name',
    [{ key: 'revenue', field: 'cost', label: 'Sales', title: 'Cost' }],
    [
      repair(
        '/columns/0/field',
        BOTH_KEYS,
        'Delete "field" and write the column as {"key":"revenue","label":"Sales"}.',
      ),
      repair(
        '/columns/0/title',
        BOTH_LABELS,
        'Delete "title" and write the column as {"key":"revenue","label":"Sales"}.',
      ),
    ],
  ],
  [
    'a field near a data column',
    [{ field: 'revenu', title: 'Sales' }],
    [FIELD, TITLE].map((message, index) =>
      repair(
        `/columns/0/${index ? 'title' : 'field'}`,
        message,
        'Write the column as {"key":"revenue","label":"Sales"}. "revenu" is not a data column. Did you mean "revenue"?',
      ),
    ),
  ],
  [
    'a field unlike any data column',
    [{ field: 'headcount' }],
    [
      repair(
        '/columns/0/field',
        FIELD,
        'Write the column as {"key":"<data column>"}. "headcount" is not a data column. Available columns: revenue, cost.',
      ),
    ],
  ],
  [
    'a field that is not text',
    [{ field: 42 }],
    [
      repair(
        '/columns/0/field',
        FIELD,
        'Write the column as {"key":"<data column>"}. Set key to the row property to show. Available columns: revenue, cost.',
      ),
    ],
  ],
  [
    'title without a field',
    [{ title: 'Sales' }],
    [
      repair(
        '/columns/0/title',
        TITLE,
        'Write the column as {"key":"<data column>","label":"Sales"}. Set key to the row property to show. Available columns: revenue, cost.',
      ),
      {
        code: 'MISSING_FIELD',
        path: '/columns/0/key',
        message: 'Spec error: columns[0] must have a "key" string',
        suggestion: 'Add a key referencing a data field. Available columns: revenue, cost',
      },
    ],
  ],
  [
    'an unusable key beside a usable field',
    [{ key: 'sum', field: 'revenue' }],
    [
      repair(
        '/columns/0/field',
        BOTH_KEYS,
        'Delete "field" and write the column as {"key":"revenue"}.',
      ),
      {
        code: 'DATA_FIELD_MISSING',
        path: '/columns/0/key',
        message:
          'Spec error: columns[0].key "sum" does not exist in data. Available columns: revenue, cost',
        suggestion: 'Use one of the available data columns: revenue, cost.',
      },
    ],
  ],
  [
    'one data column defined twice in different spellings',
    [{ key: 'revenue' }, { field: 'revenue' }],
    [repair('/columns/1/field', FIELD, 'Write the column as {"key":"revenue"}.')],
  ],
  [
    'an unrelated error on the same column',
    [{ key: 'revenue', title: 'Sales', heatmap: {}, bar: {} }],
    [
      repair(
        '/columns/0/title',
        TITLE,
        'Write the column as {"key":"revenue","label":"Sales","heatmap":{},"bar":{}}.',
      ),
      {
        code: 'INVALID_VALUE',
        path: '/columns/0',
        message:
          'Spec error: columns[0] has multiple visual features (heatmap, bar). Only one is allowed per column.',
        suggestion: 'Keep only one visual feature per column. Remove all but one of: heatmap, bar',
      },
    ],
  ],
];

describe('table columns with chart names', () => {
  it.each(cases)('repairs %s', (_name, columns, expected) => {
    expect(reported(table(columns))).toEqual(expected);
  });

  it('reports the repair beside a data error when there are no rows to match', () => {
    const errors = reported(table([{ field: 'revenue', title: 'Sales' }], 'rows.csv'));
    expect(errors.map(({ path }) => path).sort()).toEqual([
      '/columns/0/field',
      '/columns/0/title',
      '/data',
    ]);
    expect(pasted(errors.find(({ path }) => path === '/columns/0/field')?.suggestion)).toEqual({
      key: 'revenue',
      label: 'Sales',
    });
  });

  it('does not read a title that is not text as a label', () => {
    const [error] = reported(table([{ key: 'revenue', title: 2024 }]));
    expect(pasted(error.suggestion)).toEqual({ key: 'revenue' });
  });

  it.each([
    [{ field: 'revenue', title: 'Sales' }],
    [{ field: 'revenu', title: 'Sales', heatmap: { palette: 'blue' } }],
    [{ key: 'sum', field: 'revenue', label: 'Sales' }],
  ])('accepts the pasted correction of %j', (column) => {
    const [error] = reported(table([column]));
    const spec = table([pasted(error.suggestion)]);
    expect(reported(spec)).toEqual([]);
    const { columns } = compileTable(spec, { width: 600, height: 300 });
    expect(columns.map(({ key, label }) => [key, label])).toEqual([['revenue', 'Sales']]);
  });

  it('shows real data columns called title and field through key', () => {
    const spec = table(
      [{ key: 'title' }, { key: 'field', label: 'Field of study' }],
      [{ title: 'Dune', field: 'Ecology' }],
    );
    const before = structuredClone(spec);
    expect(reported(spec)).toEqual([]);
    const layout = compileTable(spec, { width: 600, height: 300 });
    expect(layout.columns.map(({ key, label }) => [key, label])).toEqual([
      ['title', 'title'],
      ['field', 'Field of study'],
    ]);
    expect(layout.rows[0].cells.map((cell) => cell.formattedValue)).toEqual(['Dune', 'Ecology']);
    expect(spec).toEqual(before);
  });

  it('corrects a chart-style column that names a data column called title', () => {
    const [error] = reported(table([{ field: 'title', title: 'Book' }], [{ title: 'Dune' }]));
    expect(pasted(error.suggestion)).toEqual({ key: 'title', label: 'Book' });
  });
});

it.each([
  [
    { field: 'revenue', label: null, title: 'Sales' },
    { key: 'revenue', label: 'Sales' },
  ],
  [
    { field: 'revenue', axis: { title: 'Sales', format: '$,.0f', grid: false } },
    { key: 'revenue', label: 'Sales', format: '$,.0f' },
  ],
  [
    { field: 'revenue', title: 'Net', format: '.1f', axis: { title: 'Sales', format: '$,.0f' } },
    { key: 'revenue', label: 'Net', format: '.1f' },
  ],
])('repairs %j into a column that validates', (column, corrected) => {
  const { errors } = validateSpec(table([column]));
  const field = errors.find(({ path }) => path === '/columns/0/field');
  expect(pasted(field?.suggestion)).toEqual(corrected);
  expect(validateSpec(table([corrected])).errors).toEqual([]);
});

/**
 * Repairs for table columns written with chart names: an encoding's `field` and `title` where a
 * column takes `key` and `label`. Every repair carries the whole corrected column, with an axis title
 * and format moved to the column, so applying it loses no setting a table has.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import { isSpecObject } from './collect';
import { nearestColumn } from './helpers';
import type { TargetedDiagnostic } from './structural';

type Input = Record<string, unknown>;

const PLACEHOLDER = '<data column>';

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

/** The data columns a table can reference: the keys of its first row. */
function dataColumns(spec: Input): string[] {
  const first = Array.isArray(spec.data) ? spec.data[0] : undefined;
  return isSpecObject(first) ? Object.keys(first) : [];
}

/** The data column an authored column means, and a note when its name needed correcting. */
function resolveKey(column: Input, columns: string[]): { key: string; note: string } {
  const names = [column.key, column.field].filter(isText);
  const exact = names.find((name) => columns.includes(name));
  if (exact !== undefined) return { key: exact, note: '' };
  const available = columns.length ? ` Available columns: ${columns.join(', ')}.` : '';
  if (names.length === 0)
    return { key: PLACEHOLDER, note: ` Set key to the row property to show.${available}` };
  // Without rows to check against, the authored name is the best answer.
  if (columns.length === 0) return { key: names[0], note: '' };
  for (const name of names) {
    const near = nearestColumn(name, columns);
    if (near !== undefined)
      return { key: near, note: ` "${name}" is not a data column. Did you mean "${near}"?` };
  }
  return { key: PLACEHOLDER, note: ` "${names[0]}" is not a data column.${available}` };
}

function correctedColumn(column: Input, key: string): string {
  const { key: _key, field: _field, label, title, axis, ...settings } = column;
  const from = isSpecObject(axis) ? axis : {};
  const text = [label, title, from.title].find((name) => typeof name === 'string');
  if (settings.format === undefined && typeof from.format === 'string')
    settings.format = from.format;
  return JSON.stringify({ key, ...(text !== undefined && { label: text }), ...settings });
}

/** Errors for the chart names one column uses, in the order `field`, `title`. */
function columnNameErrors(column: Input, index: number, columns: string[]): ValidationError[] {
  const { key, note } = resolveKey(column, columns);
  const corrected = correctedColumn(column, key);
  const renamed = (from: string, to: string, meaning: string): ValidationError => {
    const both = column[to] !== undefined;
    return {
      code: 'INVALID_VALUE',
      path: jsonPointer('columns', index, from),
      message: both
        ? `Table columns use "${to}", not "${from}". This column sets both.`
        : `Table columns use "${to}", not "${from}". ${meaning}`,
      suggestion: `${both ? `Delete "${from}" and write` : 'Write'} the column as ${corrected}.${note}`,
    };
  };
  const errors: ValidationError[] = [];
  if (Object.hasOwn(column, 'field'))
    errors.push(renamed('field', 'key', 'The key names a property of each data row.'));
  if (Object.hasOwn(column, 'title'))
    errors.push(renamed('title', 'label', 'The label is the header text and defaults to the key.'));
  return errors;
}

/**
 * Whether a column's `field` accounts for its missing `key`, so one repair covers both. A `key`
 * that is present with the wrong type keeps its own error.
 */
export function fieldExplainsMissingKey(column: Input): boolean {
  return column.key === undefined && Object.hasOwn(column, 'field');
}

/**
 * Targeted errors for `field` and `title` on table columns, scoped to the generic structural
 * errors they replace. Reads the raw document and tolerates malformed columns.
 */
export function tableColumnDiagnostics(spec: Input): TargetedDiagnostic[] {
  if (!Array.isArray(spec.columns)) return [];
  const columns = dataColumns(spec);
  return spec.columns.flatMap((column: unknown, index) => {
    if (!isSpecObject(column)) return [];
    const found = columnNameErrors(column, index, columns).map((error) => ({
      error,
      scope: error.path,
    }));
    if (fieldExplainsMissingKey(column))
      found.push({ error: found[0].error, scope: jsonPointer('columns', index, 'key') });
    return found;
  });
}

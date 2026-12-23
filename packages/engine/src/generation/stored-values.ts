/** Finds filter values that the rows hold in another form, which the engine's comparison misses. */
import type { DataRow, FilterPredicate } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../compiler/types';
import { evaluatePredicate } from '../transforms/predicates';
import type { Condition } from './filter';
import type { GenerationRequest } from './types';

const DATE_ONLY = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;
const ISO_LIKE = /^\d{4}(-\d{2}|$)/;

/** The times text can stand for. A date without a time is midnight in UTC or in local time. */
function timesOf(text: string): number[] {
  const [, year, month = '1', day = '1'] = DATE_ONLY.exec(text) ?? [];
  const local = year ? [new Date(Number(year), Number(month) - 1, Number(day)).getTime()] : [];
  return [Date.parse(text), ...local].filter((time) => !Number.isNaN(time));
}

/**
 * What a value means as true or false and as a time in milliseconds. Outside a temporal field
 * only ISO text counts as a date, because `Date.parse` reads "Store 1" as one.
 */
function meaningsOf(value: unknown, temporal: boolean): (boolean | number)[] {
  if (typeof value === 'boolean') return [value];
  if (value instanceof Date) return [value.getTime()];
  if (typeof value === 'number') return value === 0 || value === 1 ? [value === 1, value] : [value];
  if (typeof value !== 'string') return [];
  const word = value.trim().toLowerCase();
  if (word === 'true' || word === 'false') return [word === 'true'];
  return temporal || ISO_LIKE.test(value) ? timesOf(value) : [];
}

/** The stored form in words, and how to write a condition that finds it. */
function describe(stored: unknown, asked: string | boolean, meaning: boolean | number) {
  if (stored instanceof Date)
    return {
      form: 'a Date object',
      suggestion: `The compact format cannot write a Date object. Store the dates as text such as "${asked}" in the rows.`,
    };
  if (typeof stored === 'string')
    return {
      form: `the text ${JSON.stringify(stored)}`,
      suggestion: `Use ${JSON.stringify(stored)}.`,
    };
  // The engine matches 0 and 1 with false and true, and other numbers with their digits as text.
  if (typeof meaning === 'boolean')
    return {
      form: typeof stored === 'boolean' ? `the boolean ${stored}` : `the number ${stored}`,
      suggestion: `Use ${meaning}.`,
    };
  return {
    form: 'a number of milliseconds since 1970',
    suggestion: `Use "${stored}".`,
  };
}

/**
 * Report each `equal` or `oneOf` value that matches no row as written but would match one after
 * a boolean or date conversion. The model never sees the rows, so it can only guess their form,
 * and a wrong guess would remove every row. A value with no counterpart is allowed.
 */
export function checkStoredValues(
  conditions: Condition[],
  { fields }: GenerationRequest,
  rows: DataRow[],
  path: string,
  errors: ValidationError[],
): void {
  /** For each field, the first stored value with each meaning. */
  const indexes = new Map<string, Map<boolean | number, unknown>>();
  const indexOf = (field: string, temporal: boolean) => {
    const known = indexes.get(field);
    if (known) return known;
    const index = new Map<boolean | number, unknown>();
    for (const row of rows)
      for (const meaning of meaningsOf(row[field], temporal))
        if (!index.has(meaning)) index.set(meaning, row[field]);
    indexes.set(field, index);
    return index;
  };
  const check = (field: string, value: string | boolean, at: string) => {
    const temporal = fields.some(({ name, type }) => name === field && type === 'temporal');
    const index = indexOf(field, temporal);
    const meaning = meaningsOf(value, temporal).find((each) => index.has(each));
    if (meaning === undefined) return;
    const asWritten = { field, equal: value } as FilterPredicate;
    if (rows.some((row) => evaluatePredicate(row, asWritten))) return;
    const { form, suggestion } = describe(index.get(meaning), value, meaning);
    errors.push({
      code: 'INVALID_VALUE',
      path: at,
      message: `No row holds ${JSON.stringify(value)} in "${field}". The rows store it as ${form}.`,
      suggestion,
    });
  };
  conditions.forEach(({ op, field, value, values }, position) => {
    const at = `${path}/${position}`;
    if (op === 'equal') check(field as string, value as string | boolean, `${at}/value`);
    if (op !== 'oneOf') return;
    (values as (string | boolean)[]).forEach((each, entry) => {
      check(field as string, each, `${at}/values/${entry}`);
    });
  });
}

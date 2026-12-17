/** Check v1 values and field predicates at their authored paths before evaluation. */
import { isSpecObject } from '../compiler/validation/collect';
import { failure } from './diagnostics';

/** A guard reports the first invalid field, or nothing for valid input. */
export type Check = (input: unknown, path: string) => ReturnType<typeof failure> | undefined;

/** Describe the repair at the same path that failed. */
export function invalid(path: string, suggestion: string) {
  return failure(
    'invalid-sequence',
    path || 'sequence',
    `Invalid value at ${path || 'sequence'}.`,
    suggestion,
  );
}

/** Check only declared keys, then report missing required fields. */
export function shape(fields: Record<string, Check>, required: string[] = []): Check {
  return (input, path) => {
    if (!isSpecObject(input) || Object.prototype.toString.call(input) !== '[object Object]')
      return invalid(path, 'Use an object.');
    const prefix = path ? `${path}.` : '';
    for (const key of Object.keys(input)) {
      if (!Object.hasOwn(fields, key))
        return invalid(
          prefix + key,
          `Remove this key. Supported fields are ${Object.keys(fields).join(', ')}.`,
        );
      const error = fields[key](input[key], prefix + key);
      if (error) return error;
    }
    for (const key of required) {
      if (!Object.hasOwn(input, key))
        return invalid(prefix + key, `Provide the required ${key} field.`);
    }
  };
}

/** Check every array item, with optional uniqueness for note definitions or references. */
export function list(item: Check, unique?: 'id' | 'ref'): Check {
  return (input, path) => {
    if (!Array.isArray(input)) return invalid(path, 'Use an array.');
    const seen = new Set<string>();
    for (const [index, entry] of input.entries()) {
      const at = `${path}[${index}]`;
      const error = item(entry, at);
      if (error) return error;
      if (unique) {
        if (seen.has(entry[unique]))
          return invalid(`${at}.${unique}`, 'Use each annotation ID only once in this list.');
        seen.add(entry[unique]);
      }
    }
  };
}

/** Check a primitive without coercing the input. */
export function scalar(test: (input: unknown) => boolean, expected: string): Check {
  return (input, path) => (test(input) ? undefined : invalid(path, `Use ${expected}.`));
}

/** Accept one of the declared literal options. */
export function choice(...options: unknown[]): Check {
  return scalar((input) => options.includes(input), options.join(' or '));
}

/** Require a string with visible content, preserving the spelling of IDs. */
export function nonblank(input: unknown): input is string {
  return typeof input === 'string' && input.trim().length > 0;
}

/** Reject non-numbers and values which cannot be represented in JSON. */
export function finite(input: unknown): input is number {
  return typeof input === 'number' && Number.isFinite(input);
}

/** Check calendar components before using the chart's Date parsing conventions. */
export function isoDate(input: unknown): input is string {
  if (
    typeof input !== 'string' ||
    !/^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?)?$/.test(
      input,
    )
  )
    return false;
  const day = input.slice(0, 10);
  // Date.parse normalizes impossible days, including February 29 in common years.
  const calendar = new Date(day);
  return (
    Number.isFinite(calendar.getTime()) &&
    calendar.toISOString().startsWith(day) &&
    Number.isFinite(Date.parse(input))
  );
}

/** Check numeric or temporal scale bounds independently of the observation window. */
export function domain(axis: 'x' | 'y'): Check {
  return (input, path) => {
    if (axis === 'y' && input === 'filtered') return;
    if (!Array.isArray(input) || input.length !== 2)
      return invalid(path, 'Supply two increasing bounds.');
    const bound =
      axis === 'x'
        ? scalar(isoDate, 'an ISO calendar date such as 2024-04-01')
        : scalar(finite, 'a finite number');
    const error = list(bound)(input, path);
    if (error) return error;
    const [lo, hi] = axis === 'x' ? input.map(Date.parse) : input;
    if (!(lo < hi) || !Number.isFinite(hi - lo))
      return invalid(path, 'Put the lower bound first and use a positive finite span.');
  };
}

const range: Check = (input, path) => {
  if (!Array.isArray(input) || input.length !== 2)
    return invalid(path, 'Supply a pair of inclusive numeric bounds.');
  const error = list(scalar(finite, 'a finite number'))(input, path);
  if (error) return error;
  if (input[0] > input[1]) return invalid(path, 'Put the lower bound first.');
};

function nonempty(item: Check): Check {
  return (input, path) =>
    Array.isArray(input) && input.length
      ? list(item)(input, path)
      : invalid(path, 'Supply a nonempty array.');
}

function fieldPredicate(input: unknown, path: string, comparisons: Record<string, Check>) {
  const value = scalar(
    (v) => typeof v === 'string' || typeof v === 'boolean' || finite(v),
    'a string, boolean or finite number',
  );
  const error = shape(
    {
      field: scalar(nonblank, 'a nonblank field name'),
      equal: value,
      oneOf: nonempty(value),
      ...comparisons,
    },
    ['field'],
  )(input, path);
  if (error) return error;
  const keys = Object.keys(input as object).filter((key) => key !== 'field');
  if (keys.length !== 1)
    return invalid(
      keys.length ? `${path}.${keys[1]}` : path,
      'Supply exactly one comparison, such as equal or oneOf.',
    );
}

/** Series selection permits only a single equal or oneOf comparison. */
export const filter: Check = (input, path) => fieldPredicate(input, path, {});

// The evaluator also walks logical groups recursively, so bound its stack use.
const MAX_POINT_DEPTH = 128;

/** A point may combine numeric, equality and validity checks with nonempty conjunctions. */
export function point(input: unknown, path: string, depth = 0): ReturnType<Check> {
  if (depth > MAX_POINT_DEPTH) return invalid(path, 'Flatten nested and groups.');
  if (isSpecObject(input) && Object.hasOwn(input, 'and'))
    return shape({ and: nonempty((child, at) => point(child, at, depth + 1)) })(input, path);
  const number = scalar(finite, 'a finite number');
  return fieldPredicate(input, path, {
    lt: number,
    lte: number,
    gt: number,
    gte: number,
    range,
    valid: choice(true, false),
  });
}

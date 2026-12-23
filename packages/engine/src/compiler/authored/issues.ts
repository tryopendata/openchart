/**
 * Builds the structural validation errors the authored visitor reports. Each issue keeps what a
 * failed union needs to merge alternatives: the literals and types it expected.
 */
import { encodePointerToken } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import { didYouMean } from '../validation/helpers';
import { TYPE_BITS } from './rule';

/** A validation error plus what the rule expected, for merging failed union alternatives. */
export interface Issue extends ValidationError {
  /** Literal values the rule accepted at this path, for const and enum failures. */
  readonly expected?: readonly unknown[];
  /** TYPE_BITS the rule accepted at this path. */
  readonly types?: number;
  /** The rejected value, kept on literal failures so a merged error can describe it. */
  readonly actual?: unknown;
}

const LIST_LIMIT = 10;
const TYPE_NAMES = /* @__PURE__ */ Object.entries(TYPE_BITS) as [string, number][];

function where(path: string): string {
  return path === '' ? 'the top level' : path;
}

/** A short, safe rendering of an authored value: no traversal of objects or arrays. */
export function describeValue(value: unknown): string {
  if (Array.isArray(value)) return 'an array';
  if (value === null) return 'null';
  switch (typeof value) {
    case 'string':
      return JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}...` : value);
    case 'object':
      return 'an object';
    case 'undefined':
      return 'undefined';
    default:
      return typeof value === 'function' ? 'a function' : String(value);
  }
}

function typeNames(mask: number): string[] {
  const numeric = (mask & TYPE_BITS.number) !== 0;
  return TYPE_NAMES.filter(([name, bit]) => mask & bit && !(numeric && name === 'integer')).map(
    ([name]) => name,
  );
}

function joinChoices(choices: readonly string[]): string {
  const shown = choices.slice(0, LIST_LIMIT);
  const rest = choices.length - shown.length;
  if (rest > 0) return `${shown.join(', ')} and ${rest} more`;
  if (shown.length < 2) return shown.join('');
  return `${shown.slice(0, -1).join(', ')} or ${shown[shown.length - 1]}`;
}

/** A value of the wrong JSON type, including NaN and the infinities. */
export function typeIssue(path: string, types: number, value: unknown): Issue {
  const wanted = joinChoices(typeNames(types));
  return {
    code: 'INVALID_TYPE',
    path,
    message: `Expected ${wanted} at ${where(path)}, got ${describeValue(value)}`,
    suggestion: `Provide ${wanted} here.`,
    types,
  };
}

/** A value outside the allowed literals, optionally alongside other accepted types. */
export function literalIssue(
  path: string,
  expected: readonly unknown[],
  value: unknown,
  types = 0,
): Issue {
  const choices = [...typeNames(types), ...expected.map((item) => JSON.stringify(item))];
  const words = expected.filter((item): item is string => typeof item === 'string');
  const hint = typeof value === 'string' ? didYouMean(value, words) : '';
  return {
    code: 'INVALID_VALUE',
    path,
    message: `Invalid value ${describeValue(value)} at ${where(path)}`,
    suggestion: `Use ${joinChoices(choices)}.${hint}`,
    expected,
    types,
    actual: value,
  };
}

/** A key a closed object does not declare. */
export function unknownFieldIssue(path: string, key: string, declared: readonly string[]): Issue {
  const parent = path.slice(0, path.lastIndexOf('/'));
  const hint = didYouMean(key, [...declared]);
  return {
    code: 'INVALID_VALUE',
    path,
    message: `Unknown field "${key}" at ${where(parent)}`,
    // A real option in the wrong place, which also happens to be spelled like timeUnit.
    suggestion:
      key === 'sizeUnit'
        ? 'Remove it. sizeUnit applies only to the size of point and beeswarm marks.'
        : hint
          ? `Rename it.${hint}`
          : `Remove it. Allowed fields: ${joinChoices(declared)}.`,
  };
}

/** A required key that is absent or undefined. */
export function missingFieldIssue(path: string, key: string, trigger?: string): Issue {
  const reason = trigger ? ` when "${trigger}" is set` : '';
  return {
    code: 'MISSING_FIELD',
    path: `${path}/${encodePointerToken(key)}`,
    message: `Missing required field "${key}" at ${where(path)}${reason}`,
    suggestion: `Add "${key}".`,
  };
}

/** A broken constraint on a well-typed value, such as a length, a bound or a pattern. */
export function constraintIssue(
  path: string,
  requirement: string,
  value: unknown,
  suggestion: string,
): Issue {
  return {
    code: 'INVALID_VALUE',
    path,
    message: `Invalid value ${describeValue(value)} at ${where(path)}: it must ${requirement}`,
    suggestion,
  };
}

/** An object or array that contains itself, which no JSON document can. */
export function cycleIssue(path: string): Issue {
  return {
    code: 'INVALID_VALUE',
    path,
    message: `Circular reference at ${where(path)}`,
    suggestion: 'Specs must be plain JSON trees. Replace the repeated object with a copy.',
  };
}

/** A value that matches more than one alternative where exactly one is allowed. */
export function ambiguousIssue(path: string): Issue {
  return {
    code: 'INVALID_VALUE',
    path,
    message: `Value at ${where(path)} matches more than one allowed form`,
    suggestion: 'Keep the fields of one form only, for example x or y but not both.',
  };
}

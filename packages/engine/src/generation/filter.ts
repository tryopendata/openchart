/** Converts between nested filter predicates and the flat list of conditions that name a parent. */
import type { FilterPredicate, FilterTransform } from '@opendata-ai/openchart-core';
import { jsonPointer } from '@opendata-ai/openchart-core';
import { isRecord } from '../compiler/authored/rule';
import type { ValidationError } from '../compiler/types';
import type { GenerationRequest } from './types';
import { MAX_NESTING, ROOT } from './vocabulary';

const tooDeep = (path: string): ValidationError => ({
  code: 'INVALID_VALUE',
  path,
  message: `This group is nested more than ${MAX_NESTING} deep.`,
  suggestion: 'Put its conditions in an earlier group, or list them at the top level.',
});

/** One entry of the flat list. Groups have an `id`; every other key depends on `op`. */
export interface Condition {
  op: string;
  parent: string;
  id?: string;
  [key: string]: unknown;
}

/** The single-condition predicate an entry stands for. */
function testOf({ op, field, value, values, min, max, valid }: Condition): FilterPredicate {
  const test = (() => {
    if (op === 'equal' || op === 'equalNumber') return { equal: value };
    if (op === 'oneOf' || op === 'oneOfNumbers') return { oneOf: values };
    if (op === 'range') return { range: [min, max] };
    if (op === 'valid') return { valid };
    return { [op]: value };
  })();
  return { field, ...test } as FilterPredicate;
}

/**
 * Build one filter step per top-level condition. Conditions must have passed `readOutput`.
 * Reports a duplicate or reserved id, a parent that is not an earlier group, an empty group, a
 * `not` with several conditions and the first group of a branch that is nested too deep.
 */
export function decodeFilter(
  conditions: Condition[],
  path: string,
  errors: ValidationError[],
): FilterTransform[] {
  const steps: FilterPredicate[] = [];
  const groups = new Map<
    string,
    { op: string; children: FilterPredicate[]; path: string; depth: number }
  >();
  // A `not` holds one predicate, so its object is filled in once its only child is known.
  const nots: { target: { not?: FilterPredicate }; children: FilterPredicate[] }[] = [];
  conditions.forEach((entry, index) => {
    const at = `${path}/${index}`;
    const parent = groups.get(entry.parent);
    const siblings = entry.parent === ROOT ? steps : parent?.children;
    if (!siblings) {
      errors.push({
        code: 'INVALID_VALUE',
        path: `${at}/parent`,
        message: `No group with id "${entry.parent}" is listed before this condition.`,
        suggestion: `Use "${ROOT}" or list the group first.`,
      });
    }
    if (entry.id === undefined) {
      siblings?.push(testOf(entry));
      return;
    }
    if (entry.id === ROOT || groups.has(entry.id)) {
      errors.push({
        code: 'INVALID_VALUE',
        path: `${at}/id`,
        message: `Group id "${entry.id}" is ${entry.id === ROOT ? 'reserved' : 'used twice'}.`,
        suggestion: 'Give each group its own id, such as g1 and g2.',
      });
      return;
    }
    const children: FilterPredicate[] = [];
    const depth = (parent?.depth ?? 0) + 1;
    if (depth === MAX_NESTING + 1) errors.push(tooDeep(at));
    groups.set(entry.id, { op: entry.op, children, path: at, depth });
    if (entry.op === 'not') {
      const target = {};
      nots.push({ target, children });
      siblings?.push(target as FilterPredicate);
    } else {
      siblings?.push({ [entry.op]: children } as unknown as FilterPredicate);
    }
  });
  for (const [id, group] of groups) {
    const count = group.children.length;
    if (count > 0 && (group.op !== 'not' || count === 1)) continue;
    errors.push({
      code: 'INVALID_VALUE',
      path: group.path,
      message: `Group "${id}" is "${group.op}" with ${count} conditions.`,
      suggestion:
        group.op === 'not'
          ? 'Give a not group exactly one condition. Put several in an and or or group inside it.'
          : `List at least one condition with parent "${id}", or remove the group.`,
    });
  }
  for (const { target, children } of nots) target.not = children[0];
  return steps.map((filter) => ({ filter }));
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isWord = (value: unknown) => typeof value === 'string' || typeof value === 'boolean';

/** The entry for one test on a field, or undefined when the compact format has no form for it. */
function entryFor(
  key: string,
  value: unknown,
  numeric: boolean,
): { op: string; [key: string]: unknown } | undefined {
  const holds = numeric ? isNumber : isWord;
  if (key === 'valid' && typeof value === 'boolean') return { op: 'valid', valid: value };
  if (key === 'equal' && holds(value)) return { op: numeric ? 'equalNumber' : 'equal', value };
  if (key === 'oneOf' && Array.isArray(value) && value.every(holds))
    return { op: numeric ? 'oneOfNumbers' : 'oneOf', values: value };
  if (!numeric) return undefined;
  if (['lt', 'lte', 'gt', 'gte'].includes(key) && isNumber(value)) return { op: key, value };
  if (key === 'range' && Array.isArray(value) && value.length === 2 && value.every(isNumber))
    return { op: 'range', min: value[0], max: value[1] };
  return undefined;
}

/** Flatten the filter steps of `transform`, parents first. Reports whatever has no compact form. */
export function encodeFilter(
  transform: unknown[],
  { fields }: GenerationRequest,
  errors: ValidationError[],
): Condition[] {
  const conditions: Condition[] = [];
  let groupCount = 0;
  let stopped = false;
  const reject = (path: string, message: string, suggestion: string) =>
    errors.push({ code: 'INVALID_VALUE', path, message, suggestion });

  const add = (predicate: unknown, parent: string, path: string, depth: number): void => {
    if (stopped) return;
    const keys = isRecord(predicate)
      ? Object.keys(predicate).filter((key) => predicate[key] !== undefined)
      : [];
    if (!isRecord(predicate) || keys.length === 0) {
      reject(path, 'This filter is not a predicate object.', 'Use { field, equal } or a group.');
      return;
    }
    const [op] = keys;
    if (keys.length === 1 && ['and', 'or', 'not'].includes(op)) {
      const inner = predicate[op];
      const children = op === 'not' ? [inner] : inner;
      if (!Array.isArray(children) || children.length === 0) {
        reject(`${path}/${op}`, `This ${op} group is empty.`, 'Add a condition or remove it.');
        return;
      }
      if (depth > MAX_NESTING) {
        // Stop at the first one: a filter that contains itself has no end of them.
        stopped = true;
        errors.push(tooDeep(path));
        return;
      }
      const id = `g${++groupCount}`;
      conditions.push({ op, id, parent });
      children.forEach((child, index) => {
        add(child, id, op === 'not' ? `${path}/not` : `${path}/${op}/${index}`, depth + 1);
      });
      return;
    }
    const field = fields.find(({ name }) => name === predicate.field);
    if (!field) {
      reject(
        `${path}/field`,
        `Field ${JSON.stringify(predicate.field) ?? 'undefined'} is not in the generation request.`,
        `Use one of: ${fields.map(({ name }) => name).join(', ')}.`,
      );
      return;
    }
    const tests = keys.filter((key) => key !== 'field');
    if (tests.length !== 1) {
      reject(
        path,
        `This predicate tests "${field.name}" ${tests.length} ways; the compact format holds one test per condition.`,
        'Write one predicate per test and join them with and.',
      );
      return;
    }
    const [key] = tests;
    const entry = entryFor(key, predicate[key], field.type === 'quantitative');
    if (!entry) {
      reject(
        path + jsonPointer(key),
        `The compact format cannot hold this ${key} test on ${field.type} field "${field.name}".`,
        field.type === 'quantitative'
          ? 'Compare a quantitative field with finite numbers.'
          : 'Compare this field with text or true and false, using equal, oneOf or valid.',
      );
      return;
    }
    conditions.push({ ...entry, field: field.name, parent });
  };

  transform.forEach((step, index) => {
    const path = `/transform/${index}`;
    if (isRecord(step) && Object.keys(step).length === 1 && 'filter' in step) {
      add(step.filter, ROOT, `${path}/filter`, 1);
      return;
    }
    reject(
      path,
      'The compact format holds filter steps only.',
      'Run other transforms in the host and offer their output as fields.',
    );
  });
  return conditions;
}

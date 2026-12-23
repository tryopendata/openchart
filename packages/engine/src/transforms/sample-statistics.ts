/**
 * Keep an undefined sample statistic from reading as a measured zero.
 *
 * A sample variance needs two values, so a smaller group's result is null. Arithmetic, numeric
 * filters and window sorts read other nulls as 0. This module follows the columns that can hold an
 * undefined statistic through a pipeline, so those steps can treat their nulls as unknown.
 */

import type {
  CalculateTransform,
  DataRow,
  Encoding,
  FilterPredicate,
  Transform,
} from '@opendata-ai/openchart-core';
import { isRecord } from '../compiler/authored/rule';
import { runCalculate } from './calculate';

/** Whether an op divides by n - 1 and is null below two values. */
export function isSampleStatistic(op: string): boolean {
  return op === 'sampleVariance' || op === 'sampleStdev';
}

/** Each output of a step, and whether a null in it can come from an undefined statistic. */
function stepOutputs(step: Transform, from: ReadonlySet<string>): [string, boolean][] {
  if ('aggregate' in step || 'joinaggregate' in step) {
    const operations = 'aggregate' in step ? step.aggregate : step.joinaggregate;
    return operations.map(({ op, field, as }) => [as, isSampleStatistic(op) || from.has(field)]);
  }
  if ('window' in step) return step.window.map(({ field, as }) => [as, from.has(field)]);
  if ('calculate' in step) {
    const { field, field2 } = step.calculate;
    return [[step.as, from.has(field) || (field2 !== undefined && from.has(field2))]];
  }
  if ('bin' in step) return [step.as].flat().map((as) => [as, from.has(step.field)]);
  if ('fold' in step) {
    const [key, value] = step.as ?? ['key', 'value'];
    return [
      [key, false],
      [value, step.fold.some((field) => from.has(field))],
    ];
  }
  return 'timeUnit' in step ? [[step.as, false]] : [];
}

/**
 * The columns that can hold an undefined sample statistic after a pipeline.
 *
 * @param before - The same columns in the rows entering the pipeline.
 */
export function nullStatisticFields(
  transforms: Transform[],
  before: ReadonlySet<string> = new Set(),
): ReadonlySet<string> {
  let fields = before;
  for (const step of transforms) {
    const collapses = 'aggregate' in step || 'density' in step;
    const next = new Set(collapses ? step.groupby?.filter((field) => fields.has(field)) : fields);
    if ('fold' in step) for (const field of step.fold) next.delete(field);
    for (const [as, unknown] of stepOutputs(step, fields)) {
      if (unknown) next.add(as);
      else next.delete(as);
    }
    fields = next;
  }
  return fields;
}

/** Run a calculate step, giving null wherever an operand is an undefined statistic. */
export function calculateMeasured(
  data: DataRow[],
  step: CalculateTransform,
  fields: ReadonlySet<string>,
): DataRow[] {
  const operands = [step.calculate.field, step.calculate.field2].filter(
    (field) => field !== undefined && fields.has(field),
  ) as string[];
  const result = runCalculate(data, step);
  if (!operands.length) return result;
  return result.map((row, index) =>
    operands.some((field) => data[index][field] === null) ? { ...row, [step.as]: null } : row,
  );
}

/** Negate a predicate, keeping an undefined statistic outside `not: { gte: 10 }` as well. */
function measuredNegation(
  predicate: FilterPredicate,
  fields: ReadonlySet<string>,
): FilterPredicate {
  if ('not' in predicate) return measuredPredicate(predicate.not, fields);
  if ('and' in predicate)
    return { or: predicate.and.map((term) => measuredNegation(term, fields)) };
  if ('or' in predicate) return { and: predicate.or.map((term) => measuredNegation(term, fields)) };
  const guarded = measuredPredicate(predicate, fields);
  if (guarded === predicate) return { not: predicate };
  return { and: [{ field: predicate.field, valid: true }, { not: predicate }] };
}

/** Make a numeric comparison false for an undefined statistic, which would otherwise compare as 0. */
export function measuredPredicate(
  predicate: FilterPredicate,
  fields: ReadonlySet<string>,
): FilterPredicate {
  if (!fields.size) return predicate;
  if ('and' in predicate)
    return { and: predicate.and.map((term) => measuredPredicate(term, fields)) };
  if ('or' in predicate) return { or: predicate.or.map((term) => measuredPredicate(term, fields)) };
  if ('not' in predicate) return measuredNegation(predicate.not, fields);
  const compares =
    'lt' in predicate ||
    'lte' in predicate ||
    'gt' in predicate ||
    'gte' in predicate ||
    'range' in predicate;
  if (!compares || !fields.has(predicate.field)) return predicate;
  return { and: [{ field: predicate.field, valid: true }, predicate] };
}

/** Apply `measuredPredicate` to the tests of every conditional channel. */
export function measuredConditions(encoding: Encoding, fields: ReadonlySet<string>): Encoding {
  if (!fields.size) return encoding;
  function guard(condition: unknown): unknown {
    if (!isRecord(condition) || !isRecord(condition.test)) return condition;
    const test = measuredPredicate(condition.test as unknown as FilterPredicate, fields);
    return { ...condition, test };
  }
  const channels = Object.entries(encoding).map(([name, channel]) => {
    if (!isRecord(channel) || !channel.condition) return [name, channel];
    const { condition } = channel;
    return [
      name,
      { ...channel, condition: Array.isArray(condition) ? condition.map(guard) : guard(condition) },
    ];
  });
  return Object.fromEntries(channels) as Encoding;
}

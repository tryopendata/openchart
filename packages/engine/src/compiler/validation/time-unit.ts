/** Check timeUnit options wherever an author writes them: on a transform or on a channel. */
import { jsonPointer } from '@opendata-ai/openchart-core';
import { isRecord } from '../authored/rule';
import type { ValidationError } from '../types';

/** Authored options before their types are known. */
interface TimeUnitOptions {
  unit?: unknown;
  week?: unknown;
  utc?: unknown;
  output?: unknown;
}

function weekError({ unit, week }: TimeUnitOptions, path: string, label: string) {
  if (typeof unit === 'string' && unit !== 'week' && unit !== 'yearweek')
    return {
      message: `Spec error: ${label}.week needs a week unit (week or yearweek), got "${unit}"`,
      path: `${path}/week`,
      code: 'INVALID_VALUE' as const,
      suggestion: 'Remove week, or change the unit to "yearweek".',
    };
  if (week === 'iso' || week === 'sunday') return;
  return {
    message: `Spec error: ${label}.week must be "iso" or "sunday"`,
    path: `${path}/week`,
    code: 'INVALID_VALUE' as const,
    suggestion: 'Set week to "iso" for Monday weeks or "sunday" for Sunday weeks.',
  };
}

/**
 * Errors in the options of one time unit.
 *
 * @param path - JSON Pointer to the object holding the options.
 * @param label - The same object in message form, such as `transform[1]`.
 */
export function timeUnitErrors(
  options: TimeUnitOptions,
  path: string,
  label: string,
): ValidationError[] {
  const { unit, week, utc, output } = options;
  const errors: ValidationError[] = [];
  if (week !== undefined) {
    const error = weekError(options, path, label);
    if (error) errors.push(error);
  }
  if (utc !== undefined && typeof utc !== 'boolean') {
    errors.push({
      message: `Spec error: ${label}.utc must be a boolean`,
      path: `${path}/utc`,
      code: 'INVALID_TYPE',
      suggestion: 'Set utc to true or false.',
    });
  }
  if (output !== undefined && output !== 'value' && output !== 'start') {
    errors.push({
      message: `Spec error: ${label}.output must be "value" or "start"`,
      path: `${path}/output`,
      code: 'INVALID_VALUE',
      suggestion: 'Set output to "value" or "start".',
    });
  } else if (
    output === 'start' &&
    typeof unit === 'string' &&
    !['year', 'yearquarter', 'yearmonth', 'yearweek', 'yearmonthdate'].includes(unit)
  ) {
    errors.push({
      message: `Spec error: ${label}.output "start" needs a truncating timeUnit (year, yearquarter, yearmonth, yearweek or yearmonthdate)`,
      path: `${path}/output`,
      code: 'INVALID_VALUE',
      suggestion: 'Use a truncating timeUnit or set output to "value".',
    });
  }
  return errors;
}

/** Errors in the object form of a channel's timeUnit, including each entry of a channel list. */
export function channelTimeUnitErrors(channel: string, input: unknown): ValidationError[] {
  const entries = Array.isArray(input) ? input : [input];
  return entries.flatMap((entry, index) => {
    if (!isRecord(entry) || !isRecord(entry.timeUnit)) return [];
    const list = Array.isArray(input);
    const path = jsonPointer('encoding', channel, ...(list ? [index] : []), 'timeUnit');
    const label = `encoding.${channel}${list ? `[${index}]` : ''}.timeUnit`;
    return timeUnitErrors(entry.timeUnit, path, label);
  });
}

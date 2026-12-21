/** Check authored transform options and indirect field reads on encoding channels. */
import { jsonPointer } from '@opendata-ai/openchart-core';
import { type Columns, predicateFields } from '../../transforms/columns';
import { downsampleErrors } from '../../transforms/downsample';
import { isWindowFrame, windowFrameErrorDetail } from '../../transforms/window-frame';
import { windowOffsetErrors } from '../../transforms/window-offset';
import type { ValidationError } from '../types';

/** Check transform options once for a leaf, independently of its encoding overrides. */
export function validateTransformOptions(
  spec: Record<string, unknown>,
  errors: ValidationError[],
): void {
  if (Array.isArray(spec.transform)) {
    const transforms = spec.transform as Record<string, unknown>[];
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      if (t && typeof t === 'object' && 'window' in t) {
        errors.push(...windowOffsetErrors(t.window, jsonPointer('transform', i)));
        if (t.frame !== undefined && !isWindowFrame(t.frame)) {
          errors.push({
            message: `Spec error: transform[${i}].frame ${windowFrameErrorDetail(t.frame)}`,
            path: jsonPointer('transform', i, 'frame'),
            code: 'INVALID_TYPE',
            suggestion: 'Use [start, end] row offsets, with null for an unbounded edge.',
          });
        }
      }
      if (t && typeof t === 'object' && 'timeUnit' in t) {
        if (t.utc !== undefined && typeof t.utc !== 'boolean') {
          errors.push({
            message: `Spec error: transform[${i}].utc must be a boolean`,
            path: jsonPointer('transform', i, 'utc'),
            code: 'INVALID_TYPE',
            suggestion: 'Set utc to true or false.',
          });
        }
        if (t.output !== undefined && t.output !== 'value' && t.output !== 'start') {
          errors.push({
            message: `Spec error: transform[${i}].output must be "value" or "start"`,
            path: jsonPointer('transform', i, 'output'),
            code: 'INVALID_VALUE',
            suggestion: 'Set output to "value" or "start".',
          });
        } else if (
          t.output === 'start' &&
          typeof t.timeUnit === 'string' &&
          !['year', 'yearquarter', 'yearmonth', 'yearweek', 'yearmonthdate'].includes(t.timeUnit)
        ) {
          errors.push({
            message: `Spec error: transform[${i}].output "start" needs a truncating timeUnit (year, yearquarter, yearmonth, yearweek or yearmonthdate)`,
            path: jsonPointer('transform', i, 'output'),
            code: 'INVALID_VALUE',
            suggestion: 'Use a truncating timeUnit or set output to "value".',
          });
        }
      }
      if (t && typeof t === 'object' && 'downsample' in t) {
        for (const error of downsampleErrors(t.downsample)) {
          errors.push({
            message: `Spec error: transform[${i}].downsample.${error.message}`,
            path: jsonPointer('transform', i, 'downsample', error.field),
            code: 'INVALID_VALUE',
            suggestion: error.suggestion,
          });
        }
      }
      // Near-miss: calculate accepts a structured expression, not a VL string expression.
      if (t && typeof t === 'object' && typeof t.calculate === 'string') {
        errors.push({
          message: `Spec error: transform[${i}].calculate must be a structured expression object, not a string`,
          path: jsonPointer('transform', i, 'calculate'),
          code: 'INVALID_TYPE',
          suggestion:
            'Use the structured form for single operations, e.g. calculate: { op: "/", field: "a", field2: "b" } with as: "ratio". For running or grouped computations use the window or aggregate transforms.',
        });
      }
    }
  }
}

/** Validate field references nested inside sort, axis labels and conditional channels. */
export function validateChannelReads(
  channel: Record<string, unknown>,
  key: string,
  columns: Columns,
  errors: ValidationError[],
): void {
  const path = jsonPointer('encoding', key);
  function read(field: unknown, path: string) {
    if (typeof field !== 'string' || columns.has(field)) return;
    errors.push({
      path,
      code: 'DATA_FIELD_MISSING',
      message: `Field "${field}" is unavailable after the authored transforms.`,
      suggestion: `Use a surviving column (${[...columns.keys()].join(', ')}) or retain "${field}" in the transform.`,
    });
  }
  if (channel.sort && typeof channel.sort === 'object' && 'field' in channel.sort)
    read(channel.sort.field, `${path}/sort/field`);
  if (channel.axis && typeof channel.axis === 'object' && 'labelField' in channel.axis)
    read(channel.axis.labelField, `${path}/axis/labelField`);
  function checkCondition(condition: unknown, path: string) {
    if (!condition || typeof condition !== 'object') return;
    if ('test' in condition) predicateFields(condition.test, `${path}/test`, read);
    if ('field' in condition) read(condition.field, `${path}/field`);
  }
  if (Array.isArray(channel.condition))
    for (const [i, item] of channel.condition.entries())
      checkCondition(item, `${path}/condition/${i}`);
  else checkCondition(channel.condition, `${path}/condition`);
}

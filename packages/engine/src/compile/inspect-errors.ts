/** Reasons `inspectSpec` returns no tree. */
import { BREAKPOINT_COMPACT_MAX, BREAKPOINT_MEDIUM_MAX } from '@opendata-ai/openchart-core';
import { describeValue } from '../compiler/authored/issues';
import { isRecord } from '../compiler/authored/rule';
import { authoredChartErrors } from '../compiler/chart-kind';
import { specFamily } from '../compiler/spec-family';
import type { ValidationError } from '../compiler/types';
import {
  collectAuthoredSpecErrors,
  isSpecObject,
  nonObjectSpecError,
} from '../compiler/validation/collect';
import type { InspectOptions } from './inspect-types';

const BREAKPOINTS: readonly unknown[] = ['compact', 'medium', 'full'];

function optionError(options: unknown): ValidationError | undefined {
  if (!isRecord(options))
    return {
      code: 'INVALID_TYPE',
      path: '/options',
      message: `The options must be an object. Got ${describeValue(options)}.`,
      suggestion: 'Pass { width: 360 } or { breakpoint: "compact" }, or omit the argument.',
    };
  const { width, breakpoint } = options as InspectOptions;
  if (width !== undefined && breakpoint !== undefined)
    return {
      code: 'INVALID_VALUE',
      path: '/options/breakpoint',
      message: 'inspectSpec takes a width or a breakpoint, not both.',
      suggestion: 'Remove one. A width picks its own breakpoint.',
    };
  if (width !== undefined && !(Number.isFinite(width) && width > 0))
    return {
      code: 'INVALID_VALUE',
      path: '/options/width',
      message: `The width must be a positive number of pixels. Got ${describeValue(width)}.`,
      suggestion: 'Pass the container width, such as 360, or omit it to list every breakpoint.',
    };
  if (breakpoint !== undefined && !BREAKPOINTS.includes(breakpoint))
    return {
      code: 'INVALID_VALUE',
      path: '/options/breakpoint',
      message: `Unknown breakpoint ${describeValue(breakpoint)}.`,
      suggestion: `Use "compact" (under ${BREAKPOINT_COMPACT_MAX}px), "medium" (up to ${BREAKPOINT_MEDIUM_MAX}px) or "full".`,
    };
}

/** The errors in the requested size, or `validateSpec`'s errors for a chart or layer document. */
export function inspectErrors(input: unknown, options: InspectOptions): ValidationError[] {
  const option = optionError(options);
  if (option) return [option];
  if (!isSpecObject(input)) return [nonObjectSpecError()];
  const family = specFamily(input);
  if (family === 'chart' || family === 'layer') return authoredChartErrors(input, family);
  if (family === undefined) return collectAuthoredSpecErrors(input, family, () => undefined);
  return [
    {
      code: 'INVALID_VALUE',
      path: '/type',
      message: `inspectSpec reads charts and layers. A ${family} document has no layers or inherited channels to resolve.`,
      suggestion: 'Read its fields where they are written, and check it with validateSpec.',
    },
  ];
}

/** Report an input that breaks traversal, such as a getter that throws, instead of throwing. */
export function inspectionFailure(error: unknown): ValidationError {
  let reason = 'reading it threw a value that has no text form';
  try {
    reason = `${error instanceof Error ? error.message : String(error)}`;
  } catch {
    // The thrown value can break this conversion too. Then the fixed reason is reported.
  }
  return {
    code: 'INVALID_VALUE',
    path: '',
    message: `The document could not be inspected: ${reason}`,
    suggestion: 'Pass a plain JSON document without getters or proxies.',
  };
}

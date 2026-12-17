/**
 * Body validation for the chart family: single-mark charts and layer specs.
 * The generic validateSpec dispatch and the chart-only compile path share it.
 */
import { MARK_TYPES } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import { validateChartSpec } from './chart';
import { validateLayerSpec } from './layer';

function authoredMarkType(mark: unknown): string | undefined {
  if (typeof mark === 'string') return mark;
  if (mark && typeof mark === 'object' && !Array.isArray(mark)) {
    return (mark as Record<string, unknown>).type as string | undefined;
  }
  return undefined;
}

/**
 * Validate a chart or layer spec's own fields. An unknown chart mark stops
 * validation: it is returned instead of pushed, and replaces every other
 * shape error, because nothing else about the spec can be checked without it.
 */
export function validateChartFamilySpec(
  spec: Record<string, unknown>,
  family: 'chart' | 'layer',
  errors: ValidationError[],
): ValidationError | undefined {
  if (family === 'layer') {
    validateLayerSpec(spec, errors);
    return undefined;
  }
  const markValue = authoredMarkType(spec.mark);
  if (!markValue || !MARK_TYPES.has(markValue)) {
    return {
      message: `Spec error: "${markValue ?? String(spec.mark)}" is not a valid mark type. Valid mark types: ${[...MARK_TYPES].join(', ')}`,
      path: '/mark',
      code: 'INVALID_VALUE',
      suggestion: `Change mark to one of: ${[...MARK_TYPES].join(', ')}`,
    };
  }
  validateChartSpec(spec, errors);
  return undefined;
}

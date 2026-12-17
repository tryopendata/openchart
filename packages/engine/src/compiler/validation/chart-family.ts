/**
 * Body validation for the chart family: single-mark charts and layer specs.
 * The generic validateSpec dispatch and the chart-only compile path share it.
 */
import { jsonPointer, MARK_TYPES } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import { validateChartSpec } from './chart';
import { layerChildError, validateLayerSpec } from './layer';
import type { TargetedDiagnostic } from './structural';

function authoredMarkType(mark: unknown): string | undefined {
  if (typeof mark === 'string') return mark;
  if (mark && typeof mark === 'object' && !Array.isArray(mark)) {
    return (mark as Record<string, unknown>).type as string | undefined;
  }
  return undefined;
}

/** The error for a chart whose mark names no known mark type, or undefined for a known one. */
function chartMarkError(spec: Record<string, unknown>): ValidationError | undefined {
  const markValue = authoredMarkType(spec.mark);
  if (markValue && MARK_TYPES.has(markValue)) return undefined;
  return {
    message: `Spec error: "${markValue ?? String(spec.mark)}" is not a valid mark type. Valid mark types: ${[...MARK_TYPES].join(', ')}`,
    path: '/mark',
    code: 'INVALID_VALUE',
    suggestion: `Change mark to one of: ${[...MARK_TYPES].join(', ')}`,
  };
}

function layerDispatch(
  spec: Record<string, unknown>,
  prefix: string,
  ancestors: ReadonlySet<object>,
  found: TargetedDiagnostic[],
): void {
  if (!Array.isArray(spec.layer)) return;
  const within = new Set(ancestors).add(spec);
  spec.layer.forEach((child: unknown, index: number) => {
    const path = prefix + jsonPointer('layer', index);
    // A layer that contains itself gets the structural cycle error instead.
    if (typeof child === 'object' && child !== null && within.has(child)) return;
    const error = layerChildError(child, index, prefix);
    if (error) found.push({ error, scope: path });
    else layerDispatch(child as Record<string, unknown>, path, within, found);
  });
}

/**
 * Targeted diagnostics for chart-family dispatch: an unknown chart mark explains the whole
 * document, and a layer entry with an unknown mark, a race or no mark explains its own entry.
 * Without these, the grammar can only report that no layer alternative matched.
 */
export function chartDispatchDiagnostics(
  spec: Record<string, unknown>,
  family: 'chart' | 'layer',
): TargetedDiagnostic[] {
  if (family === 'chart') {
    const error = chartMarkError(spec);
    return error ? [{ error, scope: '' }] : [];
  }
  const found: TargetedDiagnostic[] = [];
  layerDispatch(spec, '', new Set(), found);
  return found;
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
  const markError = chartMarkError(spec);
  if (markError) return markError;
  validateChartSpec(spec, errors);
  return undefined;
}

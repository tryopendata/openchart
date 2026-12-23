/** Sizes on point and beeswarm marks: the units and limits of every number an author can write. */
import { jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import { isSpecObject } from './collect';

type Input = Record<string, unknown>;

/**
 * Ceiling above which a point size is, in practice, always an imported
 * Vega-Lite *area* value rather than an intentional radius. VL defines point
 * `size` as symbol area in px^2 (size: 110 is a ~12px-wide dot); openchart's
 * `mark.size` and `encoding.size` ranges are a radius in px (default 5), so
 * VL-habit values render as chart-swallowing discs. Radii up to the ceiling
 * stay legal: a 50px bubble is enormous but plausible as a deliberate choice.
 */
const MAX_PLAUSIBLE_POINT_RADIUS = 50;

function oversizeError(name: string, path: string, value: number): ValidationError {
  const radius = Math.max(1, Math.round(Math.sqrt(value / Math.PI)));
  return {
    message: `Spec error: ${name} is a radius in pixels, and ${value} would draw a ${Math.round(value * 2)}px-wide circle. This usually means the value was written in Vega-Lite's units, where point size is an area in px^2.`,
    path,
    code: 'INVALID_VALUE',
    suggestion: `Point sizes are radii in px (default 5, typical 2-12). For the dot a Vega-Lite size of ${value} draws, use ${radius} (r = sqrt(area / pi)).`,
  };
}

function checkConditionalNumber(
  value: unknown,
  name: string,
  path: string,
  errors: ValidationError[],
): void {
  if (value === undefined) return;
  if (typeof value === 'number' && value > 0 && Number.isFinite(value)) {
    if (value > MAX_PLAUSIBLE_POINT_RADIUS) errors.push(oversizeError(name, path, value));
    return;
  }
  errors.push({
    message: `Spec error: ${name} must be a positive number of pixels, got ${typeof value === 'number' ? value : JSON.stringify(value)}`,
    path,
    code: typeof value === 'number' ? 'INVALID_VALUE' : 'INVALID_TYPE',
    suggestion: 'Use a radius in px, e.g. value: 8. To leave points out, filter the data.',
  });
}

/** A condition picks between constants: a field's raw values have no pixel scale to read. */
function checkConditions(size: Input, errors: ValidationError[]): void {
  const listed = Array.isArray(size.condition);
  const conditions = listed ? (size.condition as unknown[]) : [size.condition];
  for (const [index, condition] of conditions.entries()) {
    if (!isSpecObject(condition)) continue;
    const at = ['encoding', 'size', 'condition', ...(listed ? [index] : [])];
    const name = `encoding.size.condition${listed ? `[${index}]` : ''}`;
    if (condition.field !== undefined)
      errors.push({
        message: `Spec error: ${name}.field has no size scale to turn its values into pixels.`,
        path: jsonPointer(...at, 'field'),
        code: 'INVALID_VALUE',
        suggestion:
          'Give the condition a value, e.g. { test: { field: "pop", gte: 1000 }, value: 12 }, or map the field with size: { field: "pop", type: "quantitative" }.',
      });
    checkConditionalNumber(condition.value, `${name}.value`, jsonPointer(...at, 'value'), errors);
  }
  checkConditionalNumber(size.value, 'encoding.size.value', '/encoding/size/value', errors);
}

function checkRange(size: Input, prefix: string, errors: ValidationError[]): void {
  const range = isSpecObject(size.scale) ? size.scale.range : undefined;
  if (!Array.isArray(range)) return;
  const worst = range.find(
    (entry) => typeof entry === 'number' && entry > MAX_PLAUSIBLE_POINT_RADIUS,
  );
  if (worst !== undefined)
    errors.push(
      oversizeError('encoding.size.scale.range', `${prefix}/encoding/size/scale/range`, worst),
    );
}

function unsupportedSizeErrors(spec: Input, markType: string): ValidationError[] {
  return ['mark', 'encoding'].flatMap((key) => {
    const block = spec[key];
    if (!isSpecObject(block) || block.size === undefined) return [];
    return [
      {
        code: 'INVALID_VALUE',
        path: jsonPointer(key, 'size'),
        message: `${key}.size has no effect on a ${markType} mark.`,
        suggestion: 'Remove size or use mark: "point" with a size in pixels or a size field.',
      },
    ];
  });
}

/**
 * Check every size an author wrote on a chart, in the base spec and in each breakpoint
 * override, at the place it was written. A number that would silently draw the wrong circle
 * fails with the conversion.
 */
export function validatePointSize(spec: Input, errors: ValidationError[]): void {
  const mark = isSpecObject(spec.mark) ? spec.mark : undefined;
  const markType = mark ? mark.type : spec.mark;
  if (markType === 'circle' || markType === 'lollipop') {
    errors.push(...unsupportedSizeErrors(spec, markType));
    return;
  }
  if (markType !== 'point' && markType !== 'beeswarm') return;

  if (typeof mark?.size === 'number' && mark.size > MAX_PLAUSIBLE_POINT_RADIUS)
    errors.push(oversizeError('mark.size', '/mark/size', mark.size));

  const size = isSpecObject(spec.encoding) ? spec.encoding.size : undefined;
  if (!isSpecObject(size)) return;
  if (size.condition !== undefined) checkConditions(size, errors);
  else if (typeof size.value === 'number' && size.value > MAX_PLAUSIBLE_POINT_RADIUS)
    errors.push(oversizeError('encoding.size.value', '/encoding/size/value', size.value));

  // A beeswarm range has no ceiling: existing swarms may use one above it.
  if (markType === 'beeswarm') return;
  checkRange(size, '', errors);
  if (!isSpecObject(spec.overrides)) return;
  for (const [breakpoint, override] of Object.entries(spec.overrides)) {
    const patch = isSpecObject(override) && isSpecObject(override.encoding) && override.encoding;
    if (patch && isSpecObject(patch.size))
      checkRange(patch.size, jsonPointer('overrides', breakpoint), errors);
  }
}

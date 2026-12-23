/** Validate chart scale outputs and changes of field or type before selecting a viewport. */
import { jsonPointer } from '@opendata-ai/openchart-core';
import { mergeEncoding } from '../../compile/merge-encoding';
import type { ValidationError } from '../types';

type Input = Record<string, unknown>;
function record(value: unknown): value is Input {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// The shared scale grammar cannot tell which outputs a channel consumes.
function checkRanges(encoding: Input, prefix: string, errors: ValidationError[]) {
  for (const channel of ['color', 'size', 'opacity', 'x', 'y', 'x2', 'y2']) {
    const input = encoding[channel];
    if (!record(input) || !record(input.scale) || !Array.isArray(input.scale.range)) continue;
    const range = input.scale.range;
    if (
      channel === 'size' &&
      (range.length !== 2 || range.some((v) => Number.isFinite(v) && v < 0))
    ) {
      errors.push({
        code: 'INVALID_VALUE',
        path: `${prefix}/encoding/size/scale/range`,
        ...(input.sizeUnit === 'area'
          ? {
              message: 'A size scale with sizeUnit "area" needs two finite, nonnegative areas.',
              suggestion:
                'Provide areas in px^2 such as [28, 1257], which draw radii of 3 to 20 px, or omit range for the mark defaults.',
            }
          : {
              message: 'A size scale needs two finite, nonnegative pixel sizes.',
              suggestion: 'Provide a range such as [3, 20] or omit range for the mark defaults.',
            }),
      });
    }
    for (let index = 0; index < range.length; index++) {
      const item = range[index];
      if (channel === 'color' ? typeof item === 'string' : Number.isFinite(item)) continue;
      const expected = channel === 'color' ? 'color string' : 'finite number';
      errors.push({
        code: 'INVALID_TYPE',
        path: prefix + jsonPointer('encoding', channel, 'scale', 'range', index),
        message: `Expected a ${expected} in the ${channel} scale range.`,
        suggestion:
          channel === 'color'
            ? 'Supply colors such as ["#124578", "#a44432"].'
            : 'Use numeric range endpoints such as [1, 10].',
      });
    }
  }
}

// A changed field can invalidate an inherited type, an axis pair or another channel's grouping.
function changedPath(path: string, patch: Input, legend: unknown): string | undefined {
  const [, section, channel, property, nested] = path.split('/');
  if (
    section === 'encoding' &&
    property === 'legend' &&
    nested &&
    record(legend) &&
    Object.hasOwn(legend, nested)
  ) {
    return jsonPointer('legend', nested);
  }
  // A patch that sets `position` also clears an inherited `orient`, so skip undefined values.
  if (section === 'legend' && record(legend) && legend[channel] !== undefined) return path;
  const keys = Object.keys(patch).filter((key) => record(patch[key]));
  if (section === 'legend' && keys.length === 0) {
    const key = record(legend) ? Object.keys(legend).find((k) => legend[k] !== undefined) : '';
    return key ? jsonPointer('legend', key) : undefined;
  }
  const target =
    section === 'encoding' && keys.includes(channel)
      ? channel
      : (keys.find(
          (key) =>
            (key === 'x' || key === 'y') &&
            record(patch[key]) &&
            ('field' in patch[key] || 'type' in patch[key]),
        ) ?? keys[0]);
  const source = patch[target];
  if (!record(source)) return;
  const base = jsonPointer('encoding', target);
  if (target === channel && property && Object.hasOwn(source, property)) {
    const changed = source[property];
    if (record(changed)) {
      if (nested && Object.hasOwn(changed, nested)) return path;
      const key = Object.keys(changed)[0];
      if (key) return base + jsonPointer(property, key);
    }
    return base + jsonPointer(property);
  }
  for (const key of ['type', 'field', 'scale', 'axis']) {
    if (!Object.hasOwn(source, key)) continue;
    const value = source[key];
    const nested = record(value) && Object.keys(value)[0];
    return base + jsonPointer(key) + (nested ? jsonPointer(nested) : '');
  }
  return base;
}

/** Check every complete encoding before selecting a width and attribute new errors to its patch. */
export function validateEffectiveEncoding(
  spec: Input,
  errors: ValidationError[],
  validate: (candidate: Input, found: ValidationError[]) => void,
) {
  if (!record(spec.encoding)) return;
  checkRanges(spec.encoding, '', errors);
  if (!record(spec.overrides)) return;
  for (const [name, override] of Object.entries(spec.overrides)) {
    if (!record(override)) continue;
    const patch = record(override.encoding) ? override.encoding : {};
    const prefix = jsonPointer('overrides', name);
    checkRanges(patch, prefix, errors);
    const encoding = mergeEncoding(spec.encoding, patch as Record<string, Input>);
    const found: ValidationError[] = [];
    const legend =
      record(override.legend) && record(spec.legend)
        ? { ...spec.legend, ...override.legend }
        : (override.legend ?? spec.legend);
    validate({ ...spec, encoding, legend, overrides: undefined }, found);
    for (const problem of found) {
      if (
        errors.some(
          (e) =>
            e.path === problem.path && e.code === problem.code && e.message === problem.message,
        )
      )
        continue;
      const path = changedPath(problem.path, patch, override.legend);
      if (path) errors.push({ ...problem, path: prefix + path });
    }
  }
}

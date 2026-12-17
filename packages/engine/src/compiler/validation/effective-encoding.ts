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

export function validateEffectiveEncoding(
  spec: Input,
  errors: ValidationError[],
  validate: (candidate: Input, found: ValidationError[]) => void,
) {
  if (!record(spec.encoding)) return;
  checkRanges(spec.encoding, '', errors);
  if (!record(spec.overrides)) return;
  for (const [name, override] of Object.entries(spec.overrides)) {
    if (!record(override) || !record(override.encoding)) continue;
    const patch = override.encoding;
    const prefix = jsonPointer('overrides', name);
    checkRanges(patch, prefix, errors);
    const changed = Object.keys(patch).filter((key) => {
      const value = patch[key];
      return record(value) && (typeof value.field === 'string' || typeof value.type === 'string');
    });
    if (!changed.length) continue;
    const encoding = mergeEncoding(spec.encoding, patch as Record<string, Input>);
    const found: ValidationError[] = [];
    validate({ ...spec, encoding, overrides: undefined }, found);
    // The grammar allows either bar orientation. A type swap must leave a value axis.
    const mark = record(spec.mark) ? spec.mark.type : spec.mark;
    if (
      mark === 'bar' &&
      record(encoding.x) &&
      record(encoding.y) &&
      [encoding.x, encoding.y].every(
        (c) => (c.type === 'ordinal' || c.type === 'nominal') && !c.aggregate,
      )
    ) {
      const axis = changed.find(
        (key) =>
          (key === 'x' || key === 'y') && record(patch[key]) && patch[key].type !== undefined,
      );
      if (axis)
        found.push({
          code: 'ENCODING_MISMATCH',
          path: jsonPointer('encoding', axis, 'type'),
          message: 'A bar needs a value axis. Both position channels are categorical.',
          suggestion: 'Use a quantitative field for one axis.',
        });
    }
    for (const problem of found) {
      // Inherited errors belong only to the base, even if a patch changes
      // another property on that channel.
      if (
        errors.some(
          (e) =>
            e.path === problem.path && e.code === problem.code && e.message === problem.message,
        )
      )
        continue;
      const [, section, key, property] = problem.path.split('/');
      if (section !== 'encoding') continue;
      const channel = key ?? changed[0];
      const source = patch[channel];
      if (!changed.includes(channel) || !record(source)) continue;
      const leaf =
        property && Object.hasOwn(source, property)
          ? property
          : source.type !== undefined
            ? 'type'
            : 'field';
      errors.push({ ...problem, path: prefix + jsonPointer('encoding', channel, leaf) });
    }
  }
}

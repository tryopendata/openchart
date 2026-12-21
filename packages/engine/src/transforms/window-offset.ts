/** Comparison offsets measure a distance. Aggregate frames have their own signed bounds. */
import type { ValidationError } from '../compiler/types';

/** Report invalid distances relative to the window transform's location in the input. */
export function windowOffsetErrors(definitions: unknown, path: string): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!Array.isArray(definitions)) return errors;
  for (const [index, definition] of definitions.entries()) {
    const op = definition?.op;
    if (op !== 'lag' && op !== 'lead' && op !== 'diff' && op !== 'pct_change') continue;
    const offset = definition.offset;
    if (offset === undefined || (Number.isSafeInteger(offset) && offset >= 0)) continue;
    errors.push({
      path: `${path}/window/${index}/offset`,
      code: 'INVALID_VALUE',
      message: `The ${op} offset must be a nonnegative safe integer.`,
      suggestion: 'Use 0 for the current row or omit offset for a distance of 1.',
    });
  }
  return errors;
}

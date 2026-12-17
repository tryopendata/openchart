import type { ValidationError } from '../types';

/** Classify a rejected channel at the property the author supplied. */
export function fieldNameCode(
  channel: unknown,
  key: 'field' | 'value' = 'field',
): ValidationError['code'] {
  if (channel === undefined) return 'MISSING_FIELD';
  if (!channel || typeof channel !== 'object' || Array.isArray(channel)) return 'INVALID_TYPE';
  const name = (channel as Record<string, unknown>)[key];
  if (name === undefined) return 'MISSING_FIELD';
  return typeof name === 'string' ? 'INVALID_VALUE' : 'INVALID_TYPE';
}

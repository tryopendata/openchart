/**
 * Only used on failed grammar checks. Legacy semantic validators descend into
 * style trees and format invalid values. Keep the structural error instead when
 * an input cannot be traversed or formatted safely. Shared objects are legal.
 */
export function canExplainInvalidInput(value: unknown, ancestors = new Set<object>()): boolean {
  if (!value || typeof value !== 'object')
    return typeof value !== 'bigint' && typeof value !== 'symbol';
  if (ancestors.has(value) || ancestors.size >= 128 || typeof value.toString !== 'function')
    return false;
  ancestors.add(value);
  for (const key of Object.keys(value)) {
    // The dimension and transform validators already handle non-JSON values
    // with precise suggestions. Do not inspect opaque rows or geography.
    if (ancestors.size === 1 && ['width', 'height', 'transform', 'data', 'geo'].includes(key))
      continue;
    if (!canExplainInvalidInput((value as Record<string, unknown>)[key], ancestors)) return false;
  }
  ancestors.delete(value);
  return true;
}

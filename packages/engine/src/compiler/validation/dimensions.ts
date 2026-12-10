/** Validation for top-level spec `width` and `height` dimensions. */
import type { ValidationError } from '../types';

function describeDimension(value: unknown): string {
  if (typeof value === 'number') return String(value);
  try {
    return JSON.stringify(value) ?? typeof value;
  } catch {
    // BigInts and circular objects can still be reported by type.
    return typeof value;
  }
}

/**
 * Validate optional top-level `width` and `height`: when present, each must be
 * a positive finite number.
 */
export function validateSpecDimensions(
  spec: Record<string, unknown>,
  errors: ValidationError[],
  prefix = '',
): void {
  for (const field of ['width', 'height'] as const) {
    const value = spec[field];
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      errors.push({
        code: typeof value === 'number' ? 'INVALID_VALUE' : 'INVALID_TYPE',
        path: `${prefix}/${field}`,
        message: `Spec error: ${field} must be a positive finite number (received ${describeDimension(value)})`,
        suggestion: `Set ${field} to a positive pixel number (e.g. ${field}: ${field === 'width' ? 600 : 500}), or omit it to use container sizing.`,
      });
    }
  }
}

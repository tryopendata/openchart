/** Validation for top-level spec `width` and `height` dimensions. */
import type { ValidationError } from '../types';

/**
 * Validate optional top-level `width` and `height`: when present, each must be
 * a positive finite number. Shared by geo map and tile map specs.
 */
export function validateSpecDimensions(
  spec: Record<string, unknown>,
  errors: ValidationError[],
): void {
  for (const field of ['width', 'height'] as const) {
    const value = spec[field];
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      errors.push({
        code: typeof value === 'number' ? 'INVALID_VALUE' : 'INVALID_TYPE',
        path: `/${field}`,
        message: `Spec error: ${field} must be a positive finite number (received ${typeof value === 'number' ? String(value) : JSON.stringify(value)})`,
        suggestion: `Set ${field} to a positive pixel number (e.g. ${field}: ${field === 'width' ? 600 : 500}), or omit it to use container sizing.`,
      });
    }
  }
}

/** Reconcile structural diagnostics before expanding an authored document. */
import type { AuthoredCheck } from '../authored/contract';
import type { ValidationError } from '../types';
import { invalidSpecError } from './collect';

/** Collect the original JSON Pointers and preserve targeted compatibility guidance. */
export function structuralErrors(
  spec: Record<string, unknown>,
  check: AuthoredCheck,
): ValidationError[] {
  return check(spec).errors;
}

/**
 * Reject invalid raw input before a rewrite can discard a key.
 * @throws {Error} When an authored field violates its family's grammar.
 */
export function assertStructure(spec: Record<string, unknown>, check: AuthoredCheck): void {
  const errors = structuralErrors(spec, check);
  if (errors.length) throw invalidSpecError(errors);
}

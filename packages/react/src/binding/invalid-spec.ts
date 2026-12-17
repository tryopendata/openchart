/** React's error channel for a rejected spec: a handled rejection, or the nearest error boundary. */

/** True for the engine's structured spec rejection, which carries `code: 'INVALID_SPEC'`. */
export function isInvalidSpec(error: unknown): error is Error {
  return error instanceof Error && 'code' in error && error.code === 'INVALID_SPEC';
}

/**
 * Hands a spec rejection to `onInvalidSpec` so the committed view stays mounted.
 *
 * @throws The original error when no handler is supplied or the error is not a spec
 * rejection, so React's error boundary receives renderer failures and handler mistakes.
 */
export function reportInvalidSpec(error: unknown, onInvalidSpec?: (error: Error) => void): void {
  if (!onInvalidSpec || !isInvalidSpec(error)) throw error;
  onInvalidSpec(error);
}

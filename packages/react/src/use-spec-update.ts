import { useCallback, useRef } from 'react';

/** A handled validation failure keeps the committed view mounted. All other failures
 * still go to React's error boundary, including mistakes in a caller's own handler. */
export function useSpecUpdate(onInvalidSpec?: (error: Error) => void) {
  const handler = useRef(onInvalidSpec);
  handler.current = onInvalidSpec;
  return useCallback((update: () => void) => {
    try {
      update();
      return true;
    } catch (error) {
      if (
        !handler.current ||
        !(error instanceof Error) ||
        !('code' in error) ||
        error.code !== 'INVALID_SPEC'
      )
        throw error;
      handler.current(error);
      return false;
    }
  }, []);
}

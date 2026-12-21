/** Check whether the rendered mark can represent the requested groups. */
import type { ValidationError } from './types';
/** Check an effective, pre-expansion leaf without evaluating transforms. */
export function validateMeasures(_spec: Record<string, unknown>, _errors: ValidationError[]): void {
  throw new Error('Inline measure validation not implemented');
}

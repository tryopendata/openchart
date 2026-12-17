/** Structural problems in an authored document, before any shorthand expansion. */
import type { ValidationError } from '../types';

/** Only unambiguous unknown fields on closed objects are eligible for opt-in removal. */
export interface AuthoredReport {
  errors: ValidationError[];
  unknownPaths: string[];
}

/** Structural checker for one authored family, before normalization or expansion. */
export type AuthoredCheck = (input: unknown) => AuthoredReport;

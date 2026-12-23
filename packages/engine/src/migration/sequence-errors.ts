/**
 * Translates sequence companion diagnostics, which use dotted paths such as `steps[0].spec`,
 * into the JSON Pointers and error codes of a migration report.
 */
import { encodePointerToken, type SequenceDiagnostic } from '@opendata-ai/openchart-core';
import type { ValidationError, ValidationErrorCode } from '../compiler/types';
import { validateSequence } from '../sequence/validate';
import { hasEntryAt, isPlainRecord } from './document';

const VALIDATION_CODES: ReadonlySet<string> = new Set<ValidationErrorCode>([
  'MISSING_FIELD',
  'INVALID_TYPE',
  'INVALID_VALUE',
  'ENCODING_MISMATCH',
  'DATA_FIELD_MISSING',
  'EMPTY_DATA',
]);

// The sequence validator reports the root as `sequence` when its path is empty.
const ROOT_LABEL = 'sequence';

/**
 * Splits a dotted path into keys, using the document to tell a key that contains `.` or `[`
 * apart from a separator: the longest own key that matches at each step wins.
 */
function dottedTokens(path: string, document: unknown): string[] {
  const tokens: string[] = [];
  let rest = path;
  let current = document;
  while (rest) {
    const index = /^\[(\d+)\]/.exec(rest);
    if (index) {
      tokens.push(index[1]);
      current = Array.isArray(current) ? current[Number(index[1])] : undefined;
      rest = rest.slice(index[0].length);
      continue;
    }
    if (tokens.length) rest = rest.replace(/^\./, '');
    const ends = (key: string) => rest.startsWith(key) && /^($|[.[])/.test(rest.slice(key.length));
    const owned = isPlainRecord(current) ? Object.keys(current).filter(ends) : [];
    const key = owned.sort((a, b) => b.length - a.length)[0] ?? /^[^.[]*/.exec(rest)![0];
    tokens.push(key);
    current = isPlainRecord(current) && Object.hasOwn(current, key) ? current[key] : undefined;
    rest = rest.slice(key.length);
  }
  return tokens;
}

/** The JSON Pointer for a sequence diagnostic path within its companion document. */
export function sequencePointer(path: string, document: unknown): string {
  const atRoot = path === ROOT_LABEL && !(isPlainRecord(document) && Object.hasOwn(document, path));
  if (atRoot) return '';
  return dottedTokens(path, document)
    .map((token) => `/${encodePointerToken(token)}`)
    .join('');
}

/**
 * A migration error for one companion diagnostic. Sequence codes have no validation equivalent,
 * so a path absent from the document is a missing field and any other path an invalid value.
 */
export function sequenceError(diagnostic: SequenceDiagnostic, document: unknown): ValidationError {
  const path = sequencePointer(diagnostic.path, document);
  const code = VALIDATION_CODES.has(diagnostic.code)
    ? (diagnostic.code as ValidationErrorCode)
    : hasEntryAt(document, path)
      ? 'INVALID_VALUE'
      : 'MISSING_FIELD';
  return { code, path, message: diagnostic.message, suggestion: diagnostic.suggestion };
}

/** The migration errors of a whole companion document. Empty when it is valid. */
export function companionErrors(companion: unknown): ValidationError[] {
  const checked = validateSequence(companion);
  return checked.ok
    ? []
    : checked.diagnostics.map((diagnostic) => sequenceError(diagnostic, companion));
}

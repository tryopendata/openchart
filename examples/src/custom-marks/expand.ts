/** Expand a custom mark into built-in layers before OpenChart sees the document. */

import type { DataRow, VizInput } from '@opendata-ai/openchart-core';
import { type ValidationError, validateSpec } from '@opendata-ai/openchart-engine';

/** A saved document whose root mark may name a custom mark and its version. */
export interface AuthoredDocument {
  mark: { type: string; version: number };
  data: DataRow[] | { values: DataRow[] };
  [property: string]: unknown;
}

/** Return the built-in spec, or errors that point into the authored document. */
export type ExpandMark = (document: AuthoredDocument) => VizInput | ValidationError[];

/** The marks one host draws, by name and then by version. */
export type CustomMarks = Record<string, Record<number, ExpandMark>>;

/**
 * Check a document and replace its custom mark with built-in layers.
 * Names containing `/` are custom. Every other document goes straight to `validateSpec`.
 * @throws Error if an expander returns layers that OpenChart rejects.
 */
export function expandCustomMark(input: unknown, marks: CustomMarks) {
  const mark = (input as Partial<AuthoredDocument> | null)?.mark;
  const name = typeof mark === 'string' ? mark : mark?.type;
  if (typeof name !== 'string' || !name.includes('/')) return validateSpec(input);

  const versions = Object.hasOwn(marks, name) ? marks[name] : undefined;
  if (!versions) {
    return failed({
      path: typeof mark === 'string' ? '/mark' : '/mark/type',
      code: 'INVALID_VALUE',
      message: `This host does not draw the custom mark "${name}".`,
      suggestion: `Add an expander for "${name}" to the host. It draws: ${Object.keys(marks).join(', ') || 'no custom marks'}.`,
    });
  }
  const version = typeof mark === 'string' ? undefined : mark?.version;
  const expand =
    typeof version === 'number' && Object.hasOwn(versions, version) ? versions[version] : undefined;
  if (!expand) {
    return failed({
      path: typeof mark === 'string' ? '/mark' : '/mark/version',
      code: version === undefined ? 'MISSING_FIELD' : 'INVALID_VALUE',
      message: `This host cannot draw "${name}" version ${JSON.stringify(version) ?? '(not set)'}.`,
      suggestion: `Set mark to {"type": "${name}", "version": <n>}. This host draws version ${Object.keys(versions).join(', ')}.`,
    });
  }

  const expanded = expand(input as AuthoredDocument);
  if (Array.isArray(expanded)) return failed(...expanded);
  const result = validateSpec(expanded);
  // Properties outside the layers keep their authored path. An error inside a
  // layer is a bug in the expander, because the author never wrote that layer.
  const internal = result.errors.find((error) => error.path.startsWith('/layer'));
  if (internal) {
    throw new Error(
      `The "${name}" expander built an invalid layer at ${internal.path}: ${internal.message}`,
    );
  }
  return result;
}

function failed(...errors: ValidationError[]) {
  return { valid: false as const, spec: null, errors };
}

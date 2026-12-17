/**
 * Check a companion against the published SequenceSpec grammar and report problems in the
 * sequence result's own conventions: dotted authored paths, `invalid-sequence` codes and the
 * destination's step ID.
 */
import type { SequenceDiagnostic, SequenceResult } from '@opendata-ai/openchart-core';
import { checkSequence } from '../compiler/authored';
import type { ValidationError } from '../compiler/types';
import { isSpecObject } from '../compiler/validation/collect';

/** `/steps/0/spec` becomes `steps[0].spec`, the path form sequence diagnostics use. */
function dottedPath(pointer: string): string {
  const segments = pointer
    .split('/')
    .slice(1)
    .map((segment) => segment.replaceAll('~1', '/').replaceAll('~0', '~'));
  return segments.reduce(
    (path, segment) =>
      /^\d+$/.test(segment) ? `${path}[${segment}]` : path ? `${path}.${segment}` : segment,
    '',
  );
}

/** The destination a path belongs to: intro, a step's authored ID, or none. */
function stepIdAt(input: Record<string, unknown>, pointer: string): string | undefined {
  if (pointer === '/intro' || pointer.startsWith('/intro/')) return 'intro';
  const index = /^\/steps\/(\d+)(?:\/|$)/.exec(pointer)?.[1];
  if (index === undefined || !Array.isArray(input.steps)) return undefined;
  const step = input.steps[Number(index)];
  const id = isSpecObject(step) ? step.id : undefined;
  return typeof id === 'string' && id.trim() ? id : undefined;
}

function toDiagnostic(input: Record<string, unknown>, error: ValidationError): SequenceDiagnostic {
  const path = dottedPath(error.path) || 'sequence';
  const diagnostic: SequenceDiagnostic = {
    code: 'invalid-sequence',
    path,
    message: `Invalid value at ${path}.`,
    suggestion: error.suggestion ?? error.message,
  };
  const stepId = stepIdAt(input, error.path);
  if (stepId !== undefined) diagnostic.stepId = stepId;
  return diagnostic;
}

/**
 * Report every grammar error in a companion the hand-written checks already accepted, or
 * nothing when it conforms.
 */
export function sequenceGrammarFailure(
  input: Record<string, unknown>,
): Extract<SequenceResult<never>, { ok: false }> | undefined {
  const { errors } = checkSequence(input);
  if (!errors.length) return undefined;
  return { ok: false, diagnostics: errors.map((error) => toDiagnostic(input, error)) };
}

/** Helpers for reporting actionable errors at authored paths. */
import type { SequenceDiagnostic, SequenceResult } from '@opendata-ai/openchart-core';
/** Return a complete, validated value. */
export function success<T>(value: T, warnings: SequenceDiagnostic[] = []): SequenceResult<T> {
  return { ok: true, value, warnings };
}
/** Report a problem without yielding a partial plan. */
export function failure(
  code: string,
  path: string,
  message: string,
  suggestion: string,
  stepId?: string,
  cause?: unknown,
): Extract<SequenceResult<never>, { ok: false }> {
  const problem: SequenceDiagnostic = { code, path, message, suggestion };
  if (stepId !== undefined) problem.stepId = stepId;
  if (cause !== undefined) Object.defineProperty(problem, 'cause', { value: cause });
  return { ok: false, diagnostics: [problem] };
}

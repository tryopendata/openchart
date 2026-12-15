/** Discover sequence support without exposing compiler state. */
import type { CompileOptions, SequenceResult } from '@opendata-ai/openchart-core';
import { activeAnnotationIds } from './annotations';
import { prepareBase } from './base';
import { success } from './diagnostics';
import type { SequenceCapability } from './types';

/** Report the series, axes, notes and motion available at the requested size. */
export function sequenceCapability(
  base: unknown,
  options?: CompileOptions,
): SequenceResult<SequenceCapability> {
  const prepared = prepareBase(base, options);
  if (!prepared.ok) return prepared;
  const notes = activeAnnotationIds(prepared.value);
  return notes.ok ? success(prepared.value.capability, prepared.warnings) : notes;
}

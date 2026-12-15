import type { Annotation, SequenceResult } from '@opendata-ai/openchart-core';
import type { Selection, SequenceContext, SequenceDomains, SequenceTarget } from './types';
export function compileTarget(
  _context: SequenceContext,
  _id: string,
  _selection: Selection,
  _domains: SequenceDomains,
  _annotations: Annotation[],
): SequenceResult<SequenceTarget> {
  throw new Error('not implemented');
}

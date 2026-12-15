import type {
  Annotation,
  SequenceAnnotation,
  SequenceReference,
  SequenceResult,
} from '@opendata-ai/openchart-core';
import type { Selection, SequenceContext, SequenceDomains } from './types';
export function resolveSequenceAnnotations(
  _context: SequenceContext,
  _selection: Selection,
  _domains: SequenceDomains,
  _definitions: SequenceAnnotation[],
  _refs: SequenceReference[],
): SequenceResult<Annotation[]> {
  throw new Error('not implemented');
}

import type { SequenceResult, SequenceViewSpec } from '@opendata-ai/openchart-core';
import type { Selection, SequenceContext, SequenceDomains } from './types';
export function resolveDomains(
  _context: SequenceContext,
  _selection: Selection,
  _view: SequenceViewSpec,
): SequenceResult<SequenceDomains> {
  throw new Error('not implemented');
}

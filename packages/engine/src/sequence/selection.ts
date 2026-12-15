import type { SequenceResult, SequenceViewSpec } from '@opendata-ai/openchart-core';
import type { Selection, SequenceContext } from './types';
export function selectSeries(
  _context: SequenceContext,
  _view: SequenceViewSpec,
): SequenceResult<Selection> {
  throw new Error('not implemented');
}

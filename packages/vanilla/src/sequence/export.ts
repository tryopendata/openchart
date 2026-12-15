import type { SequenceResult } from '@opendata-ai/openchart-core';
import type { PreparedSequence, SequenceTarget } from '@opendata-ai/openchart-engine';
export function exportTargetSVG(
  _host: HTMLElement,
  _plan: PreparedSequence,
  _target: SequenceTarget,
): SequenceResult<string> {
  throw new Error('not implemented');
}

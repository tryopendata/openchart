/** Absolute-time sequence sampling. */
import type {
  SequenceResult,
  SequenceSample,
  SequenceSchedule,
  SequenceSpec,
} from '../types/sequence';
export function sequenceSchedule(_spec: SequenceSpec): SequenceResult<SequenceSchedule> {
  throw new Error('not implemented');
}
export function sequenceAt(_schedule: SequenceSchedule, _ms: number): SequenceSample {
  throw new Error('not implemented');
}

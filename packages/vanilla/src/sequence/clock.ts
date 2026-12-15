import type { SequenceInterval } from '@opendata-ai/openchart-core';
import type { TransitionClock } from '../transition/types';

/** Authored boundaries contain all tracks, including exits and labels. */
export function sequenceClock({ durationMs, ease }: SequenceInterval): TransitionClock {
  const phase = { duration: durationMs, ease };
  return {
    update: phase,
    exit: phase,
    updateDelayMs: 0,
    enterDelayMs: 0,
    exitMs: durationMs,
    enterMs: durationMs,
    totalMs: durationMs,
  };
}

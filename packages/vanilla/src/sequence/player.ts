import type { PreparedSequence } from '@opendata-ai/openchart-engine';
import type { FrameSink, PlayerOptions, SequencePlayer } from './types';
export function createSequencePlayer(
  _plan: PreparedSequence,
  _frames: FrameSink,
  _options?: PlayerOptions,
): SequencePlayer {
  throw new Error('not implemented');
}

import type { SequenceInterval } from '@opendata-ai/openchart-core';
import type { MotionScene, Painter, PreparePaint } from './types';
export function createSegment(
  _scene: MotionScene,
  _interval: SequenceInterval,
  _painters: PreparePaint[],
): Painter {
  throw new Error('not implemented');
}

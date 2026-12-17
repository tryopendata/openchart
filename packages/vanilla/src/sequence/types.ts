/** Private rendering contract. Only the player owns time or requests frames. */
import type { SequenceInterval, SequenceResult, SequenceSample } from '@opendata-ai/openchart-core';
import type { PreparedSequence, SequenceTarget } from '@opendata-ai/openchart-engine';
import type { PlaybackFrameScheduler } from '../playback/clock';

/** Browser instances are opaque when a Node consumer only prepares a sequence. */
export type BrowserInstance<Name extends string> =
  typeof globalThis extends Record<Name, { prototype: infer Instance }> ? Instance : unknown;

/** One installed endpoint, with a canonical source scene kept offscreen. */
export interface MotionScene {
  source: SVGElement;
  svg: SVGElement;
  from: SequenceTarget;
  to: SequenceTarget;
}
export interface Painter {
  paint(progress: number): void;
  dispose(): void;
}
export type PreparePaint = (scene: MotionScene) => Painter;
export type InstallView = (
  target: SequenceTarget,
  mode: 'moving' | 'settled',
) => BrowserInstance<'SVGElement'>;
export interface FrameSink {
  still(target: SequenceTarget): void;
  sample(sample: SequenceSample): void;
  dispose(): void;
}
export interface SequenceSnapshot {
  timeMs: number;
  durationMs: number;
  stepId: string | null;
  playing: boolean;
  ended: boolean;
}
export interface SequenceController {
  play(): SequenceResult<void>;
  pause(): SequenceResult<void>;
  seek(ms: number): SequenceResult<void>;
  goTo(id: string): SequenceResult<void>;
  showBase(): SequenceResult<void>;
  replay(): SequenceResult<void>;
  subscribe(listener: (state: SequenceSnapshot) => void): () => void;
}
export interface SequencePlayer extends SequenceController {
  getState(): SequenceSnapshot;
  suspend(): void;
  setMotion(enabled: boolean): void;
  rebind(plan: PreparedSequence, frames: FrameSink): void;
  destroy(): void;
}
export interface PlayerOptions {
  scheduler?: PlaybackFrameScheduler;
  motion?: boolean;
  canPlay?: () => boolean;
  waitingForStart?: () => boolean;
  painted?: () => void;
}
export interface FrameFactory {
  install: InstallView;
  intro(svg: SVGElement, target: SequenceTarget, style: PreparedSequence['introStyle']): Painter;
  segment(scene: MotionScene, interval: SequenceInterval): Painter;
  source(target: SequenceTarget): SVGElement;
}

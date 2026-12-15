/** Portable, base-relative destinations for a single chart. Times are absolute milliseconds. */
import type { Annotation, TextAnnotation } from './spec';

/** Portable values compared with the chart's field predicate semantics. */
export type SequenceValue = string | number | boolean;
/** Select whole series without changing the base transformation pipeline. */
export type SequenceFilter =
  | { field: string; equal: SequenceValue }
  | { field: string; oneOf: SequenceValue[] };
/** Identify a single observation in transformed data. */
export type SequencePoint =
  | SequenceFilter
  | { field: string; lt: number }
  | { field: string; lte: number }
  | { field: string; gt: number }
  | { field: string; gte: number }
  | { field: string; range: [number, number] }
  | { field: string; valid: boolean }
  | { and: SequencePoint[] };
/** Temporary notes may follow one plotted observation instead of literal coordinates. */
export type SequenceAnnotation =
  | (Annotation & { id: string })
  | (Omit<TextAnnotation, 'x' | 'y'> & { id: string; point: SequencePoint });
/** An existing note's visibility in a single destination. */
export interface SequenceReference {
  ref: string;
  visible?: boolean;
}
/** Only framing, series selection and annotation visibility may vary. */
export interface SequenceViewSpec {
  transform?: [{ filter: SequenceFilter }];
  encoding?: {
    x?: { scale: { domain: [string, string] } };
    y?: { scale: { domain: [number, number] | 'filtered'; zero?: boolean; nice?: boolean } };
  };
  annotations?: SequenceReference[];
}
/** The clock and destination for one change. */
export interface SequenceStep {
  id: string;
  name?: string;
  atMs: number;
  durationMs: number;
  ease?: 'smooth' | 'gentle';
  spec: SequenceViewSpec;
}
/** A timed companion to a chart. This can be saved separately from ordinary animation settings. */
export interface SequenceSpec {
  version: 1;
  start?: 'manual' | 'visible';
  intro?: { style: 'none' | 'fade' | 'draw'; durationMs: number; spec?: SequenceViewSpec };
  annotations?: SequenceAnnotation[];
  steps: SequenceStep[];
}
/** A problem located in the authored sequence or chart. */
export interface SequenceDiagnostic {
  code: string;
  path: string;
  stepId?: string;
  message: string;
  suggestion: string;
  /** Original exception on unexpected compiler failures. Omitted from JSON logs. */
  cause?: unknown;
}
/** Preparation never hands back partially playable plans. */
export type SequenceResult<T> =
  | { ok: true; value: T; warnings: SequenceDiagnostic[] }
  | { ok: false; diagnostics: SequenceDiagnostic[] };
/** One resolved interval, including the reserved opening view. */
export interface SequenceInterval {
  id: string;
  atMs: number;
  durationMs: number;
  endMs: number;
  ease: 'smooth' | 'gentle';
}
/** Validated timeline, with intro first and absolute end times. */
export interface SequenceSchedule {
  start: 'manual' | 'visible';
  intervals: SequenceInterval[];
  durationMs: number;
}
/** History-independent position at an explicit time. */
export interface SequenceSample {
  timeMs: number;
  fromId: string | null;
  stepId: string;
  phase: 'intro' | 'transition' | 'hold';
  localMs: number;
  progress: number;
}

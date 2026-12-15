/** Static destinations shared by the renderer and headless inspection. */
import type {
  Annotation,
  ChartLayout,
  ChartSpec,
  DataRow,
  Mark,
  Rect,
  SequenceResult,
  SequenceSchedule,
  SequenceSpec,
} from '@opendata-ai/openchart-core';
import type { PreparedChart } from '../compile/prepare';
/** Continuous data limits in epoch milliseconds and numeric y units. */
export interface SequenceDomains {
  x: [number, number];
  y: [number, number];
}
/** Resolved support and eligible authoring choices at a specific viewport. */
export interface SequenceCapability {
  series: string[];
  domains: SequenceDomains;
  annotationIds: string[];
  motion: boolean;
  xType: 'time' | 'utc';
  yType: 'linear';
}
/** A settled chart and its full unclipped motion geometry. */
export interface SequenceTarget {
  id: string | null;
  series: string[];
  domains: SequenceDomains;
  annotations: Annotation[];
  /** JSON pointers to the base or its companion when note visibility changes the indices. */
  annotationPaths?: string[];
  layout: ChartLayout;
  drawMarks: Mark[];
  plotClip: Rect;
}
/** Read-only results of resolving a companion against its base. */
export interface PreparedSequence {
  durationMs: number;
  schedule: SequenceSchedule;
  base: SequenceTarget;
  introStyle: NonNullable<SequenceSpec['intro']>['style'];
  motion: boolean;
  resolveStep(id: string): SequenceResult<SequenceTarget>;
}
/** Field names after the base transforms run. */
export interface SequenceFields {
  x: string;
  y: string;
  color: string;
}
/** Per-compile inputs kept private to the engine. */
export interface SequenceContext {
  spec: ChartSpec;
  prepared: PreparedChart;
  fields: SequenceFields;
  base: SequenceTarget;
  capability: SequenceCapability;
}
/** Series and rows in their original order, before reframing. */
export interface Selection {
  series: string[];
  hidden: string[];
  rows: DataRow[];
}

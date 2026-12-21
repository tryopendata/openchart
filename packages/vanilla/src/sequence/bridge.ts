/** The ordinary mount knows only this opaque opt-in contract. The factory lives in /sequence. */
import type {
  ChartInput,
  CompileOptions,
  LayerInput,
  SequenceDiagnostic,
  SequenceResult,
  SequenceSpec,
} from '@opendata-ai/openchart-core';
import type { PreparedSequence } from '@opendata-ai/openchart-engine';
import type { UnresolvedPaint } from '@opendata-ai/openchart-engine/internal';
import type { BrowserInstance, InstallView, SequenceController } from './types';

/** Only the subpath's factory can supply a binding. */
export const sequenceKey = Symbol('OpenChart sequence');

/** An opaque companion for createChart and chart.update. */
export interface SequenceBinding {
  /** Check for an equivalent companion during reactive layout publication. */
  matches(other: unknown): boolean;
  readonly [sequenceKey]: {
    readonly annotations?: SequenceSpec['annotations'];
    stage(
      base: ChartInput | LayerInput,
      options: CompileOptions,
      annotations?: SequenceSpec['annotations'],
    ): SequenceResult<PreparedSequence>;
    attach(host: SequenceHost, plan: PreparedSequence): SequenceSession;
  };
}

/** Everything supplied by the chart that owns this session. */
export interface SequenceHost {
  container: BrowserInstance<'HTMLElement'>;
  install: InstallView;
  /** Reconcile readers synchronously once the requested frame is painted. */
  layout?(): void;
  canPlay(): boolean;
  paintIssues?(): { base: readonly UnresolvedPaint[]; annotations: readonly UnresolvedPaint[] };
  report(problem: SequenceDiagnostic): void;
}

/** Commands exposed on chart.sequence. */
export interface ChartSequenceController extends SequenceController {
  /** Render a settled destination without moving the playhead. */
  exportSVG(id: string): SequenceResult<string>;
}

/** Private lifetime of an accepted binding. */
export interface SequenceSession {
  controller: ChartSequenceController;
  readonly blocked: boolean;
  resetForEdit(): void;
  suspend(cause?: unknown): void;
  rebind(plan: PreparedSequence): void;
  destroy(): void;
}

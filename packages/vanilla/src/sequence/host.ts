/** Stage a companion before committing any change to the mounted chart. */
import type {
  ChartInput,
  CompileOptions,
  LayerInput,
  SequenceDiagnostic,
  SequenceSpec,
} from '@opendata-ai/openchart-core';
import type { PreparedSequence } from '@opendata-ai/openchart-engine';
import type { MountOptions } from '../mount-types';
import {
  type SequenceBinding,
  type SequenceHost,
  type SequenceSession,
  sequenceKey,
} from './bridge';

/** Keep one accepted plan and session across automatic reflows. */
export function createSequenceHost(
  view: Omit<SequenceHost, 'report'>,
  restore: () => void,
  options?: MountOptions,
) {
  let session: SequenceSession | undefined;
  let binding: SequenceBinding | undefined;
  let plan: PreparedSequence | undefined;

  function report(problem: SequenceDiagnostic) {
    if (typeof options?.onSequenceDiagnostic === 'function') options.onSequenceDiagnostic(problem);
    else
      (options?.onWarn ?? console.warn)(
        `${problem.path}: ${problem.message} ${problem.suggestion}`,
      );
  }

  function destroy() {
    session?.destroy();
    session = undefined;
    binding = undefined;
    plan = undefined;
  }

  function stage(
    spec: ChartInput | LayerInput,
    size: CompileOptions,
    next: SequenceBinding | null | undefined = binding,
    reflow = false,
    annotations?: SequenceSpec['annotations'],
  ) {
    const factory = next?.[sequenceKey];
    if (!next || !factory) {
      restore();
      report({
        code: 'invalid-binding',
        path: 'sequence',
        message: 'Invalid sequence binding.',
        suggestion: 'Use chartSequence(spec).',
      });
      return null;
    }
    const proposal = factory.stage(spec, size, annotations);
    if (!proposal.ok) {
      restore();
      if (reflow) session?.suspend();
      proposal.diagnostics.forEach(report);
      return null;
    }
    return () => {
      if (!reflow) destroy();
      binding = next;
      plan = proposal.value;
      if (session) session.rebind(plan);
      else {
        session = factory.attach({ ...view, report }, plan);
        view.layout?.();
      }
      proposal.warnings.forEach(report);
    };
  }

  return {
    stage,
    suspend: (cause: unknown) => session?.suspend(cause),
    destroy,
    get binding() {
      return binding;
    },
    get base() {
      return plan?.base.layout;
    },
    get session() {
      return session;
    },
  };
}

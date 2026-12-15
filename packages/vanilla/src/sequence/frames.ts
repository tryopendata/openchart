/** Keep one reversible painter or one clean still installed at a time. */
import type { SequenceSample } from '@opendata-ai/openchart-core';
import type { PreparedSequence, SequenceTarget } from '@opendata-ai/openchart-engine';
import type { FrameFactory, FrameSink, Painter } from './types';

/**
 * Resolve an ID supplied by the prepared schedule.
 * @throws Error if the plan is missing an endpoint it promised during preparation.
 */
export function scheduledTarget(plan: PreparedSequence, id: string): SequenceTarget {
  const target = plan.resolveStep(id);
  if (!target.ok)
    throw new Error(`Missing prepared sequence destination "${id}".`, {
      cause: target.diagnostics,
    });
  return target.value;
}

// Within one plan the series, scale limits and active note IDs determine the view.
function sameView(from: SequenceTarget, to: SequenceTarget): boolean {
  return (
    from.layout === to.layout ||
    (from.domains.x.every((value, i) => value === to.domains.x[i]) &&
      from.domains.y.every((value, i) => value === to.domains.y[i]) &&
      from.series.length === to.series.length &&
      from.series.every((name, i) => name === to.series[i]) &&
      from.annotations.length === to.annotations.length &&
      from.annotations.every((note, i) => note.id === to.annotations[i].id))
  );
}

/** Bind a prepared schedule to a host without installing intermediate source views. */
export function createSequenceFrames(plan: PreparedSequence, factory: FrameFactory): FrameSink {
  const intervals = new Map(plan.schedule.intervals.map((interval) => [interval.id, interval]));
  let settled: string | null | undefined;
  let intervalId: string | undefined;
  let painter: Painter | undefined;
  let disposed = false;

  function still(target: SequenceTarget) {
    if (disposed || settled === target.id) return;
    painter?.dispose();
    painter = undefined;
    intervalId = undefined;
    factory.install(target, 'settled');
    settled = target.id;
  }

  function enter({ stepId, fromId }: SequenceSample) {
    const to = scheduledTarget(plan, stepId);
    const from = fromId === null ? null : scheduledTarget(plan, fromId);
    if (from && sameView(from, to)) return still(to);

    painter?.dispose();
    settled = undefined;
    const source = from && factory.source(from);
    const svg = factory.install(to, 'moving');
    painter =
      from && source
        ? factory.segment({ source, svg, from, to }, intervals.get(stepId)!)
        : factory.intro(svg, to, plan.introStyle);
  }

  return {
    still,
    sample(frame) {
      if (disposed) return;
      if (frame.phase === 'hold') return still(scheduledTarget(plan, frame.stepId));
      if (intervalId !== frame.stepId) {
        enter(frame);
        intervalId = frame.stepId;
      }
      painter?.paint(frame.progress);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      painter?.dispose();
      painter = undefined;
    },
  };
}

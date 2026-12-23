import { prepareSequence } from '@opendata-ai/openchart-engine';

/**
 * The series each settled step shows, for a text alternative to playback.
 *
 * @throws {Error} When the sequence can't play on this chart.
 */
export function describeSteps(spec, sequence) {
  const plan = prepareSequence(spec, sequence, { width: 640, height: 400 });
  if (!plan.ok) throw new Error(plan.diagnostics[0].message);
  return sequence.steps.map(({ id }) => {
    const step = plan.value.resolveStep(id);
    if (!step.ok) throw new Error(step.diagnostics[0].message);
    return `${id}: ${step.value.series.join(', ')}`;
  });
}

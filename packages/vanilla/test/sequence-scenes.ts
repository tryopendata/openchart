import type { SequenceResult } from '@opendata-ai/openchart-core';
import { prepareSequence } from '@opendata-ai/openchart-engine';
import { rates, sequence } from '../../../examples/src/data/chart-sequences';
import { renderChartSVG } from '../src/svg-renderer';
import type { MotionScene } from '../src/sequence/types';
export function value<T>(result: SequenceResult<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
export function example(width = 640, long = false) {
  return value(prepareSequence(rates(long), sequence(), { width, height: 420 }));
}
export function scene(before: string, after: string, width = 640): MotionScene {
  const plan = example(width);
  const from = value(plan.resolveStep(before));
  const to = value(plan.resolveStep(after));
  const draw = (view: typeof from) =>
    renderChartSVG({ ...view.layout, marks: view.drawMarks }, document.createElement('div'), {
      plotClip: view.plotClip,
    });
  return { from, to, source: draw(from), svg: draw(to) };
}

/** Stage all destinations and check the renderer before installing any view. */
import type {
  CompileOptions,
  SequenceDiagnostic,
  SequenceResult,
} from '@opendata-ai/openchart-core';
import { type PreparedSequence, prepareSequence } from '@opendata-ai/openchart-engine';

import type { UnresolvedPaint } from '@opendata-ai/openchart-engine/internal';
import { hasSequenceRenderer } from '../renderers/marks';

/** Check the mark registry once, outside the render and seek paths. */
export function prepareSequenceScene(
  base: unknown,
  input: unknown,
  options: CompileOptions,
): SequenceResult<PreparedSequence> {
  const result = prepareSequence(base, input, options);
  if (!result.ok) return result;
  for (const interval of result.value.schedule.intervals) {
    const step = result.value.resolveStep(interval.id);
    if (!step.ok) return step;
    if (
      step.value.drawMarks.some(
        (mark) =>
          (mark.type === 'line' || mark.type === 'point') && !hasSequenceRenderer(mark.type),
      )
    )
      return {
        ok: false,
        diagnostics: [
          {
            code: 'unsupported-renderer',
            path: 'base.mark',
            stepId: interval.id,
            message: 'A custom renderer replaced a sequence mark.',
            suggestion: 'Use the built-in SVG renderers for lines and points.',
          },
        ],
      };
  }
  return result;
}

/** Only a sequence’s annotations add paint to the base chart’s scope. */
export function companionIssues(issues: readonly UnresolvedPaint[]): UnresolvedPaint[] {
  return issues
    .filter(({ path }) => path.startsWith('/annotations/'))
    .map(({ path, expression }) => ({ path: `/sequence${path}`, expression }));
}

export function paintDiagnostics(
  issues: readonly UnresolvedPaint[],
  stepId: string,
): SequenceDiagnostic[] {
  return issues.map(({ path }) => ({
    code: 'export-failed',
    path,
    stepId,
    message: 'This color needs publisher CSS that is unavailable in a standalone SVG.',
    suggestion: 'Use a concrete color, a registered theme role or a CSS variable with a fallback.',
  }));
}

/** Only a sequence's annotations add paint to the base chart's scope. */
import type { SequenceDiagnostic } from '@opendata-ai/openchart-core';
import type { UnresolvedPaint } from '@opendata-ai/openchart-engine/internal';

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

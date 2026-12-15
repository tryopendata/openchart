/** Export a prepared destination without reading any animated geometry. */
import type { SequenceDiagnostic, SequenceResult } from '@opendata-ai/openchart-core';
import type { PreparedSequence, SequenceTarget } from '@opendata-ai/openchart-engine';
import { exportSVG } from '../export';
import { createRenderContext } from '../render-context';
import { renderChartSVG } from '../svg-renderer';
import { prepareSettledExportTheme } from '../theme-style-block';

/** Serialize the settled layout with the mounted chart's current theme tokens. */
export function exportTargetSVG(
  host: HTMLElement,
  plan: PreparedSequence,
  target: SequenceTarget,
): SequenceResult<string> {
  try {
    const svg = renderChartSVG(target.layout, host.ownerDocument.createElement('div'), {
      context: createRenderContext({ interactive: false }),
      plotClip: target.layout === plan.base.layout ? undefined : target.plotClip,
    });
    const live = host.querySelector<SVGElement>('svg.oc-chart');
    prepareSettledExportTheme(live ?? svg, svg, target.layout.theme);
    return { ok: true, value: exportSVG(svg), warnings: [] };
  } catch (cause) {
    const problem: SequenceDiagnostic = {
      code: 'export-failed',
      path: 'id',
      stepId: target.id ?? undefined,
      message: 'Could not serialize the requested chart destination.',
      suggestion: 'Check the SVG renderer and the document containing the chart.',
    };
    Object.defineProperty(problem, 'cause', { value: cause });
    return { ok: false, diagnostics: [problem] };
  }
}

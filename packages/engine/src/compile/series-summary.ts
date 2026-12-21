/** Preview the series summary before allocating the chart note band. */
import type { LayoutStrategy, ResolvedTheme } from '@opendata-ai/openchart-core';
import { resolveRendererKey } from '../charts/post-process';
import { requireChartRenderer } from '../charts/registry';
import type { NormalizedChartSpec } from '../compiler/types';
import { computeEndpointLabels } from '../endpoint-labels/compute';
import { buildSeriesSummary, type SeriesSummaryEntry } from '../layout/budget';
import { computeChartScales } from './chart-scales';
import type { InternalCompileOptions } from './internal-options';

/**
 * Series-summary preview for the up-front note reserve. The summary text is a
 * series key and its last value. buildSeriesSummary excludes opportunistically
 * placed muted names, so marks computed against the container rect yield the
 * same summary entries the final marks do.
 *
 * @throws Error if the engine has no renderer for the selected summary key.
 */
export function previewSeriesSummary(
  chartSpec: NormalizedChartSpec,
  renderSpec: NormalizedChartSpec,
  strategy: LayoutStrategy,
  theme: ResolvedTheme,
  options: InternalCompileOptions,
  plan: { endpointLabelsDemoted?: boolean },
): SeriesSummaryEntry[] {
  const area = { x: 0, y: 0, width: options.width, height: options.height };
  const { scales } = computeChartScales(renderSpec, area, theme, chartSpec);
  const renderer = requireChartRenderer(
    resolveRendererKey(renderSpec.markType, renderSpec.encoding, renderSpec.markDef),
  );
  const drawMarks = renderer(renderSpec, scales, area, strategy, theme, options.width);
  const marks = options.observationWindow?.marks(drawMarks) ?? drawMarks;
  const observationSpec = options.observationWindow?.spec ?? chartSpec;
  const endpointLabels = computeEndpointLabels(
    observationSpec,
    marks,
    theme,
    area,
    strategy,
    plan.endpointLabelsDemoted,
    options.measureText,
    scales.x?.type,
  );
  if (endpointLabels.entries.length > 0) return [];
  return buildSeriesSummary(
    computeEndpointLabels(
      observationSpec,
      marks,
      theme,
      area,
      undefined,
      false,
      options.measureText,
      scales.x?.type,
    ).entries,
    options.width,
    theme,
    options.measureText,
  );
}

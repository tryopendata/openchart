/** Compile a layer whose leaves share one facet channel into one grid of panels. */
import type { ChartLayout, EncodingChannel, ThemeConfig } from '@opendata-ai/openchart-core';
import { countOverlapFillSeries } from '../charts/line/area';
import { groupByField } from '../charts/utils';
import { seriesIdentificationWarnings } from '../compiler/a11y-warnings';
import type { NormalizedChartSpec } from '../compiler/types';
import { computeScales, type PartitionedSpec } from '../layout/scales';
import { compilePreparedChart } from './chart';
import { computeChartScales } from './chart-scales';
import type { FacetLayer, FacetLeaf } from './facet-leaves';
import type { InternalCompileOptions } from './internal-options';
import { buildLayerA11y } from './layer-accessibility';
import type { layerDiagnosticRouter } from './layer-diagnostics';
import { sharePanelPositions, sharePositions } from './layer-scales';
import { panelResolution } from './panel-resolution';
import type { PreparedChart } from './prepare';
import { buildRenderSpec, desugarRowColumn } from './render-spec';
import { buildSizeScale, sizeScaleDefaultsFor } from './size-scale';
import { applyThemeScheme } from './theme-scheme';
import { resolveCompileTheme } from './theme-sources';
import { layoutWarnings, WARNINGS } from './warnings';

/** One prepared leaf with the theme its marks draw in. */
export interface FacetedLayerLeaf {
  prepared: PreparedChart;
  theme: ThemeConfig;
  zIndex: number;
}

/** Shared mappings don't depend on where a panel sits. */
const UNIT_AREA = { x: 0, y: 0, width: 1, height: 1 };

function withoutFacet(spec: NormalizedChartSpec): NormalizedChartSpec {
  const { facet: _facet, row: _row, column: _column, ...encoding } = spec.encoding;
  return { ...spec, encoding, endpointLabels: false };
}

/** Keep a radius worth the same value in every panel when only one leaf sizes its marks. */
function pinSizeDomain(spec: NormalizedChartSpec): NormalizedChartSpec {
  const size = spec.encoding.size as EncodingChannel | undefined;
  const defaults = sizeScaleDefaultsFor(spec.markType);
  if (!size || !('field' in size) || size.scale?.domain || !defaults) return spec;
  const domain = buildSizeScale(size, spec.data, defaults)?.domain;
  if (!domain) return spec;
  return {
    ...spec,
    encoding: { ...spec.encoding, size: { ...size, scale: { ...size.scale, domain } } },
  };
}

/** Every panel key once, in authored leaf order, then in row order within a leaf. */
function panelKeys(rows: Map<string, unknown>[]): string[] {
  return [...new Set(rows.flatMap((panels) => [...panels.keys()]))];
}

/**
 * Plan the grid from the first leaf, then draw every leaf in each panel against the same
 * positions. A leaf without rows for a panel draws nothing there.
 * @throws Error if a prepared leaf cannot be rendered.
 */
export function compileFacetedLayer(
  inputs: FacetedLayerLeaf[],
  options: InternalCompileOptions,
  diagnostics: ReturnType<typeof layerDiagnosticRouter>,
): ChartLayout {
  const desugared = inputs.map(({ prepared: { chartSpec } }) =>
    desugarRowColumn(chartSpec, chartSpec),
  );
  const { direction } = desugared[0];
  const field = desugared[0].chartSpec.encoding.facet!.field;
  const partitioned = inputs.map(({ prepared }) => {
    const chartSpec: PartitionedSpec = { ...prepared.chartSpec, stackPartition: field };
    return { ...prepared, chartSpec };
  });
  const shared = sharePositions(partitioned, false, true);
  const resolution = panelResolution(partitioned[0].chartSpec.resolve, direction);
  const independent = (['x', 'y'] as const).filter((axis) => resolution[axis] === 'independent');

  const themes = inputs.map(({ prepared, theme }) =>
    resolveCompileTheme(theme, prepared.options, prepared.chartSpec.locale),
  );
  const charts = shared.leaves.map(({ chartSpec }, index) =>
    withoutFacet(applyThemeScheme(chartSpec, themes[index])),
  );
  const visible = charts.map((chart) => {
    const render = pinSizeDomain(buildRenderSpec(chart));
    if (render.markType !== 'area') return render;
    const scales = computeScales(render, UNIT_AREA, render.data);
    return { ...render, overlapFillSeriesCount: countOverlapFillSeries(render, scales) };
  });
  const rows = visible.map(({ data }) => groupByField(data, field));

  // An independent axis fits the panel's rows, so it starts from the authored channel again.
  const panels = new Map<string, NormalizedChartSpec[]>();
  const panelSpecs = (key: string) => {
    const cached = panels.get(key);
    if (cached) return cached;
    const specs = visible.map((spec, index) => {
      const { chartSpec, panelRanks } = inputs[index].prepared;
      const encoding = { ...spec.encoding };
      for (const axis of independent) {
        const channel = chartSpec.encoding[axis];
        const sort = panelRanks?.get(key)?.[axis];
        if (channel) encoding[axis] = sort ? { ...channel, sort } : channel;
      }
      return { ...spec, encoding, data: rows[index].get(key) ?? [] };
    });
    const pinned = independent.length ? sharePanelPositions(specs, independent) : specs;
    panels.set(key, pinned);
    return pinned;
  };

  const leaves = charts.map(
    (chartSpec, index): FacetLeaf => ({
      chartSpec,
      theme: themes[index],
      options: inputs[index].prepared.options,
      colorScale: computeChartScales(visible[index], UNIT_AREA, themes[index], chartSpec).scales
        .color,
      panelSpec: (key) => panelSpecs(key)[index],
    }),
  );
  const facetLayer: FacetLayer = {
    leaves,
    keys: panelKeys(rows),
    paintOrder: inputs.map((_, index) => index).sort((a, b) => inputs[a].zIndex - inputs[b].zIndex),
  };

  const [primary] = shared.leaves;
  const current: InternalCompileOptions = {
    ...options,
    width: primary.options.width,
    height: primary.options.height,
    layerGuides: charts,
    facetLayer,
    [WARNINGS]: primary.options[WARNINGS],
    onDiagnostic: diagnostics?.(0, 'both', shared.sources, primary.breakpoint),
  };
  const layout = compilePreparedChart(primary.expandedSpec, current, {
    ...primary,
    options: current,
  });
  for (const { options: leafOptions, chartSpec } of shared.leaves.slice(1))
    layoutWarnings(
      leafOptions,
      'series-identity',
      '/legend',
      seriesIdentificationWarnings(chartSpec),
    );
  diagnostics?.shared(layout, shared.sources);

  const figure = shared.leaves.map((leaf) => ({
    ...leaf,
    chartSpec: desugarRowColumn(leaf.chartSpec, leaf.chartSpec).chartSpec,
  }));
  return {
    ...layout,
    a11y: buildLayerA11y(figure, layout.marks, layout, {
      field,
      panelCount: facetLayer.keys.length,
    }),
  };
}

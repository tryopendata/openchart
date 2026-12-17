/** computeDimensions with a real measured plan, plus the spec, theme and legends the dimension tests share. */

import type { CategoricalLegendLayout } from '@opendata-ai/openchart-core';
import { getLayoutStrategy, resolveTheme } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../compiler/types';
import { computeDimensions as computePlannedDimensions } from '../layout/dimensions';
import { createMeasureFn, resolveLayoutPlan } from '../layout/plan';
import { legendGap } from '../legend/wrap';

// Tests supply a real measured plan; mocked legend dimensions isolate reservation assertions.
export function computeDimensions(
  spec: Parameters<typeof computePlannedDimensions>[0],
  options: Parameters<typeof computePlannedDimensions>[1],
  legend: Parameters<typeof computePlannedDimensions>[2],
  theme: Parameters<typeof computePlannedDimensions>[3],
  strategy = getLayoutStrategy('full'),
  watermark = true,
  suppliedPlan?: Parameters<typeof computePlannedDimensions>[6],
) {
  const plan =
    suppliedPlan ??
    resolveLayoutPlan(
      spec,
      spec,
      options,
      theme,
      strategy,
      watermark,
      createMeasureFn(options.measureText),
    );
  if (!suppliedPlan && 'entries' in legend) {
    plan.legendContent = {
      ...plan.legendContent,
      entries: legend.entries,
      // Computed legend content has no top-left slot; the layout's top-left sits in the top band.
      position: legend.position === 'top-left' ? 'top' : legend.position,
      height: legend.bounds.height,
      legendWidth: legend.bounds.width,
    };
    if (legend.position === 'bottom' && legend.entries.length > 0) {
      const reserve = legend.bounds.height + legendGap(options.width);
      plan.chrome = { ...plan.chrome, bottomHeight: plan.chrome.bottomHeight + reserve };
    }
  }
  return computePlannedDimensions(spec, options, legend, theme, strategy, watermark, plan);
}

export const baseSpec: NormalizedChartSpec = {
  markType: 'line',
  markDef: { type: 'line' },
  data: [
    { date: '2020-01-01', value: 10 },
    { date: '2021-01-01', value: 20 },
  ],
  encoding: {
    x: { field: 'date', type: 'temporal' },
    y: { field: 'value', type: 'quantitative' },
  },
  chrome: { title: { text: 'Test Chart' } },
  annotations: [],
  responsive: true,
  theme: {},
  labels: { density: 'auto', format: '', prefix: '' },
  chromeLayout: 'notes',
  autoThin: false,
  watermark: true,
  hiddenSeries: [],
  seriesStyles: {},
  display: 'full',
  highlight: [],
  userExplicit: {
    chrome: false,
    legend: false,
    endpointLabels: false,
    xAxis: false,
    yAxis: false,
    labels: false,
    animation: false,
    watermark: false,
    crosshair: false,
  },
};

export const lightTheme = resolveTheme(baseSpec.theme);

export const emptyLegend: CategoricalLegendLayout = {
  position: 'top',
  entries: [],
  bounds: { x: 0, y: 0, width: 0, height: 0 },
  labelStyle: {
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: 400,
    fill: '#333',
    lineHeight: 1.3,
  },
  swatchSize: 12,
  swatchGap: 6,
  swatchChipFill: lightTheme.colors.annotationFill,
  entryGap: 16,
};

export const topLegend: CategoricalLegendLayout = {
  ...emptyLegend,
  position: 'top',
  entries: [{ label: 'US', color: '#1b7fa3', shape: 'line' }],
  bounds: { x: 0, y: 0, width: 400, height: 28 },
};

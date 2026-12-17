/**
 * Shared annotation fixtures: a four-year line chart, its plot area and the
 * full and compact layout strategies the annotation suites compute against.
 */
import type { Annotation, LayoutStrategy, Rect } from '@opendata-ai/openchart-core';
import { NORMALIZED_CHART_DEFAULTS } from '../../charts/__tests__/normalized-chart.test-support';
import type { NormalizedChartSpec } from '../../compiler/types';
import { computeScales } from '../../layout/scales';
import { type AnnotationContext, computeAnnotations } from '../compute';
import { heuristicMeasure } from '../geometry';

/** The plot area every annotation suite lays out against, in px. */
export const chartArea: Rect = { x: 50, y: 20, width: 500, height: 300 };

/** The desktop strategy: inline annotations and full labels. */
export const fullStrategy: LayoutStrategy = {
  labelMode: 'all',
  legendPosition: 'right',
  annotationPosition: 'inline',
  axisLabelDensity: 'full',
  chromeMode: 'full',
  legendMaxHeight: -1,
};

/** The phone strategy, where annotations move to tooltips unless auto-thinned. */
export const compactStrategy: LayoutStrategy = {
  labelMode: 'none',
  legendPosition: 'top',
  annotationPosition: 'tooltip-only',
  axisLabelDensity: 'minimal',
  chromeMode: 'full',
  legendMaxHeight: -1,
};

/** A normalized four-year line chart (10 to 40) carrying the given annotations. */
export function makeSpec(annotations: Annotation[]): NormalizedChartSpec {
  return {
    ...NORMALIZED_CHART_DEFAULTS,
    markType: 'line',
    markDef: { type: 'line' },
    data: [
      { date: '2019-01-01', value: 10 },
      { date: '2020-01-01', value: 20 },
      { date: '2021-01-01', value: 30 },
      { date: '2022-01-01', value: 40 },
    ],
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
    },
    chrome: {},
    annotations,
    responsive: true,
    theme: {},
    labels: { density: 'auto', format: '', prefix: '' },
  };
}

/**
 * Lays out the given annotations on the shared line chart with the desktop
 * strategy, light mode, no obstacles and an SVG that ends at the plot edge.
 */
export function layoutAnnotations(annotations: Annotation[], ctx: Partial<AnnotationContext> = {}) {
  const spec = makeSpec(annotations);
  const scales = computeScales(spec, chartArea, spec.data);
  return computeAnnotations(spec, {
    scales,
    chartArea,
    strategy: fullStrategy,
    isDark: false,
    obstacles: [],
    svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
    measure: heuristicMeasure,
    ...ctx,
  });
}

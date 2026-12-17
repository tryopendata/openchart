/** Shared line and area fixtures: single, multi-series and gapped specs on one plot area. */
import type { LayoutStrategy, Rect } from '@opendata-ai/openchart-core';
import { adaptTheme, resolveTheme } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../../../compiler/types';
import { NORMALIZED_CHART_DEFAULTS } from '../../__tests__/normalized-chart.test-support';

/** The default theme adapted for dark mode. */
export const DARK_THEME = adaptTheme(resolveTheme());

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

/** The plot area every line and area suite lays out against, in px. */
export const chartArea: Rect = { x: 50, y: 20, width: 500, height: 300 };

/** The desktop strategy with every label shown. */
export const fullStrategy: LayoutStrategy = {
  labelMode: 'all',
  legendPosition: 'right',
  annotationPosition: 'inline',
  axisLabelDensity: 'full',
  chromeMode: 'full',
  legendMaxHeight: -1,
};

/** A normalized single-series temporal line. */
export function makeSingleSeriesSpec(): NormalizedChartSpec {
  return {
    ...NORMALIZED_CHART_DEFAULTS,
    markType: 'line',
    markDef: { type: 'line', point: true },
    data: [
      { date: '2020-01-01', value: 10 },
      { date: '2021-01-01', value: 40 },
      { date: '2022-01-01', value: 30 },
    ],
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    labels: { density: 'auto', format: '', prefix: '' },
  };
}

/** A normalized temporal line with one series per color value. */
export function makeMultiSeriesSpec(): NormalizedChartSpec {
  return {
    ...NORMALIZED_CHART_DEFAULTS,
    markType: 'line',
    markDef: { type: 'line', point: true },
    data: [
      { date: '2020-01-01', value: 10, country: 'US' },
      { date: '2021-01-01', value: 40, country: 'US' },
      { date: '2022-01-01', value: 30, country: 'US' },
      { date: '2020-01-01', value: 15, country: 'UK' },
      { date: '2021-01-01', value: 35, country: 'UK' },
      { date: '2022-01-01', value: 45, country: 'UK' },
    ],
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
      color: { field: 'country', type: 'nominal' },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    labels: { density: 'auto', format: '', prefix: '' },
  };
}

/** A normalized temporal line with null observations. */
export function makeMissingDataSpec(): NormalizedChartSpec {
  return {
    ...NORMALIZED_CHART_DEFAULTS,
    markType: 'line',
    markDef: { type: 'line', point: true },
    data: [
      { date: '2020-01-01', value: 10 },
      { date: '2021-01-01', value: null },
      { date: '2022-01-01', value: 30 },
    ],
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    labels: { density: 'auto', format: '', prefix: '' },
  };
}

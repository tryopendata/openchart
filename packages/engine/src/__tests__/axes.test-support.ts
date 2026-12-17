/** Shared normalized line spec, plot area, theme and layout strategies for the axis test files. */

import type { LayoutStrategy } from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../compiler/types';

export const lineSpec: NormalizedChartSpec = {
  markType: 'line',
  markDef: { type: 'line' },
  data: [
    { date: '2020-01-01', value: 100 },
    { date: '2021-01-01', value: 500 },
    { date: '2022-01-01', value: 300 },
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

export const chartArea = { x: 50, y: 50, width: 500, height: 300 };

export const theme = resolveTheme();

export const fullStrategy: LayoutStrategy = {
  labelMode: 'all',
  legendPosition: 'right',
  annotationPosition: 'inline',
  axisLabelDensity: 'full',
  chromeMode: 'full',
  legendMaxHeight: -1,
};

export const minimalStrategy: LayoutStrategy = {
  labelMode: 'none',
  legendPosition: 'top',
  annotationPosition: 'tooltip-only',
  axisLabelDensity: 'minimal',
  chromeMode: 'full',
  legendMaxHeight: -1,
};

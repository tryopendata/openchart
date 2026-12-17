/** Shared horizontal bar fixtures: simple, grouped and signed specs on one plot area. */
import type { LayoutStrategy, Rect } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../../../compiler/types';
import { NORMALIZED_CHART_DEFAULTS } from '../../__tests__/normalized-chart.test-support';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

/** The plot area every bar suite lays out against, in px. */
export const chartArea: Rect = { x: 80, y: 20, width: 500, height: 300 };

// Default container width for tests that don't exercise the narrow-container
// grouped-bar reclaim gate. Wide enough (>= NARROW_VIEWPORT_MAX) that the gate
// stays off, matching the prior default geometry.
export const CONTAINER_WIDTH = 800;

/** The desktop strategy with every label shown. */
export const fullStrategy: LayoutStrategy = {
  labelMode: 'all',
  legendPosition: 'right',
  annotationPosition: 'inline',
  axisLabelDensity: 'full',
  chromeMode: 'full',
  legendMaxHeight: -1,
};

/** Normalized single-series horizontal bars, one per fruit. */
export function makeSimpleBarSpec(): NormalizedChartSpec {
  return {
    ...NORMALIZED_CHART_DEFAULTS,
    markType: 'bar',
    markDef: { type: 'bar' },
    data: [
      { category: 'Apple', value: 50 },
      { category: 'Banana', value: 30 },
      { category: 'Cherry', value: 70 },
    ],
    encoding: {
      x: { field: 'value', type: 'quantitative' },
      y: { field: 'category', type: 'nominal' },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    labels: { density: 'auto', format: '', prefix: '' },
  };
}

/** Normalized horizontal bars grouped by a color series. */
export function makeGroupedBarSpec(): NormalizedChartSpec {
  return {
    ...NORMALIZED_CHART_DEFAULTS,
    markType: 'bar',
    markDef: { type: 'bar' },
    data: [
      { category: 'Q1', value: 50, region: 'East' },
      { category: 'Q1', value: 40, region: 'West' },
      { category: 'Q2', value: 60, region: 'East' },
      { category: 'Q2', value: 55, region: 'West' },
      { category: 'Q3', value: 45, region: 'East' },
      { category: 'Q3', value: 70, region: 'West' },
    ],
    encoding: {
      // Grouped is opt-out since v8 (stacked is now the default): stamp
      // stack: null explicitly so this fixture stays grouped.
      x: { field: 'value', type: 'quantitative', stack: null },
      y: { field: 'category', type: 'nominal' },
      color: { field: 'region', type: 'nominal' },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    labels: { density: 'auto', format: '', prefix: '' },
  };
}

/** Normalized horizontal bars with signed values. */
export function makeNegativeBarSpec(): NormalizedChartSpec {
  return {
    ...NORMALIZED_CHART_DEFAULTS,
    markType: 'bar',
    markDef: { type: 'bar' },
    data: [
      { category: 'Growth', value: 15 },
      { category: 'Decline', value: -10 },
      { category: 'Stable', value: 2 },
    ],
    encoding: {
      x: { field: 'value', type: 'quantitative' },
      y: { field: 'category', type: 'nominal' },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    labels: { density: 'auto', format: '', prefix: '' },
  };
}

// ---------------------------------------------------------------------------
// computeBarMarks tests

/** Shared pie fixtures: basic, small-slice and donut specs and the unlabelled fallback check. */
import type { ChartLayout, ChartSpec, LayoutStrategy, Rect } from '@opendata-ai/openchart-core';
import { expect } from 'vitest';
import { compileChart } from '../../../compile';
import type { NormalizedChartSpec } from '../../../compiler/types';
import { NORMALIZED_CHART_DEFAULTS } from '../../__tests__/normalized-chart.test-support';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

/** The square plot area every pie suite lays out against, in px. */
export const chartArea: Rect = { x: 50, y: 20, width: 400, height: 400 };

/** The desktop strategy with every label shown. */
export const fullStrategy: LayoutStrategy = {
  labelMode: 'all',
  legendPosition: 'right',
  annotationPosition: 'inline',
  axisLabelDensity: 'full',
  chromeMode: 'full',
  legendMaxHeight: -1,
};

/** Asserts a compiled pie drew the same marks and legend as its `labels: false` compile. */
export function expectUnlabelledFallback(
  input: ChartSpec,
  layout: ChartLayout,
  width: number,
  height: number,
) {
  const unlabelled = compileChart({ ...input, labels: false }, { width, height, onWarn: () => {} });
  expect(layout.marks).toEqual(unlabelled.marks);
  expect(layout.legend).toEqual(unlabelled.legend);
}

/** A normalized pie of four categories (40, 30, 20, 10). */
export function makeBasicPieSpec(): NormalizedChartSpec {
  return {
    ...NORMALIZED_CHART_DEFAULTS,
    markType: 'arc',
    markDef: { type: 'arc' },
    data: [
      { category: 'A', value: 40 },
      { category: 'B', value: 30 },
      { category: 'C', value: 20 },
      { category: 'D', value: 10 },
    ],
    encoding: {
      y: { field: 'value', type: 'quantitative' },
      color: { field: 'category', type: 'nominal' },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    labels: { density: 'auto', format: '', prefix: '' },
  };
}

/** A normalized pie with slices small enough to group. */
export function makeSmallSlicePieSpec(): NormalizedChartSpec {
  return {
    ...NORMALIZED_CHART_DEFAULTS,
    markType: 'arc',
    markDef: { type: 'arc' },
    data: [
      { category: 'Big', value: 90 },
      { category: 'Medium', value: 7 },
      { category: 'Tiny1', value: 1 },
      { category: 'Tiny2', value: 1 },
      { category: 'Tiny3', value: 1 },
    ],
    encoding: {
      y: { field: 'value', type: 'quantitative' },
      color: { field: 'category', type: 'nominal' },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    labels: { density: 'auto', format: '', prefix: '' },
  };
}

/** A normalized donut. */
export function makeDonutSpec(): NormalizedChartSpec {
  return {
    ...NORMALIZED_CHART_DEFAULTS,
    markType: 'arc',
    markDef: { type: 'arc', innerRadius: 0.5 },
    data: [
      { segment: 'Desktop', users: 55 },
      { segment: 'Mobile', users: 35 },
      { segment: 'Tablet', users: 10 },
    ],
    encoding: {
      y: { field: 'users', type: 'quantitative' },
      color: { field: 'segment', type: 'nominal' },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    labels: { density: 'auto', format: '', prefix: '' },
  };
}

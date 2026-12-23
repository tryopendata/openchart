/** A saved box plot and the host that draws it. */

import type { DataRow, TableSpec } from '@opendata-ai/openchart-core';
import { expandBoxplot } from './boxplot';
import { type CustomMarks, expandCustomMark } from './expand';
import { createCustomMarkHost } from './host';

const minutes = {
  Harbor: [12, 18, 21, 24, 26, 31, 34, 72],
  Hillside: [20, 28, 33, 38, 41, 47, 52],
  Riverside: [9, 14, 15, 17, 19, 22, 25],
};

/** Save this document. It holds the authored mark and rows, never the expanded layers. */
export const clinicWaits = {
  mark: { type: 'newsroom/boxplot', version: 1 },
  data: Object.entries(minutes).flatMap(([clinic, waits]) =>
    waits.map((wait) => ({ clinic, wait })),
  ),
  encoding: {
    x: { field: 'wait', type: 'quantitative', title: 'Minutes waited', axis: { format: '.0f' } },
    y: { field: 'clinic', type: 'nominal', title: 'Clinic' },
  },
  chrome: { title: 'Hillside patients wait longest', source: 'Illustrative data' },
};

/** Keep a version for as long as saved documents name it. */
export const marks: CustomMarks = { 'newsroom/boxplot': { 1: expandBoxplot } };

/** Draw the chart and report anything the author has to fix. */
export function drawClinicWaits(container: HTMLElement) {
  const host = createCustomMarkHost(container, {
    marks,
    onErrors: (errors) => {
      for (const { path, message, suggestion } of errors)
        console.error(`${path}: ${message} ${suggestion}`);
    },
  });
  host.render(clinicWaits);
  return host;
}

/** A table with every drawn value, for `createTable` or `renderStaticSVG`. */
export function clinicWaitsTable(): TableSpec {
  const { spec } = expandCustomMark(clinicWaits, marks);
  return {
    type: 'table',
    data: (spec as { data: DataRow[] }).data,
    columns: [
      { key: 'clinic', label: 'Clinic' },
      { key: 'boxLow', label: 'Lower whisker' },
      { key: 'boxQ1', label: 'Lower quartile' },
      { key: 'boxMedian', label: 'Median' },
      { key: 'boxQ3', label: 'Upper quartile' },
      { key: 'boxHigh', label: 'Upper whisker' },
      { key: 'boxCount', label: 'Values' },
      { key: 'boxOutliers', label: 'Outliers' },
    ],
  };
}

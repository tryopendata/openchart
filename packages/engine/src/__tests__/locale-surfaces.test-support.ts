/** German temporal spec, table and raw-value fixtures shared by the chart locale test files. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { compileChart } from '../compile';

export const options = { width: 680, height: 400 };

export const data = [
  { date: '2024-03-01', amount: 1234.5 },
  { date: '2024-04-01', amount: 2469 },
];

export const fields = (layout: ReturnType<typeof compileChart>) =>
  [...layout.tooltipDescriptors.values()].map((tip) => ({
    title: tip.title,
    fields: tip.fields.map(({ label, value }) => ({ label, value })),
  }));

export const labels = (layout: ReturnType<typeof compileChart>) =>
  layout.marks.flatMap((mark) => ('label' in mark && mark.label ? [mark.label.text] : []));

export const table = {
  type: 'table',
  locale: 'de-DE',
  data,
  columns: [
    { key: 'amount', type: 'quantitative', format: ',.1f' },
    { key: 'date', type: 'temporal', format: '%B' },
  ],
  totalRow: true,
  search: true,
};

export const rawData = [
  { name: 'A', x: 1234.5678, value: 2469.1356, upper: 3000.2468, size: 9876.5432 },
];

export const rawX = { field: 'x', type: 'quantitative' } satisfies ChartSpec['encoding']['x'];

export const rawName = { field: 'name', type: 'nominal' } satisfies ChartSpec['encoding']['x'];

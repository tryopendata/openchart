/** Calendar boundaries on panel axes and temporal y axes. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../index';

const panels: ChartSpec = {
  mark: 'point',
  data: [
    { group: 'A', date: '2023-01-01', value: 1 },
    { group: 'A', date: '2024-01-01', value: 2 },
    { group: 'B', date: '2023-01-01', value: 3 },
    { group: 'B', date: '2023-04-01', value: 4 },
  ],
  encoding: {
    x: { field: 'date', type: 'temporal' },
    y: { field: 'value', type: 'quantitative' },
    facet: { field: 'group', type: 'nominal', columns: 2 },
  },
};

it('shares quarter ticks with a panel that only has year starts', () => {
  const layout = compileChart(panels, { width: 1200, height: 420 });
  const quarters = ['2023-01-01', '2023-04-01', '2023-07-01', '2023-10-01', '2024-01-01'];
  expect(
    layout.facet?.panels.map(({ axes }) =>
      axes.x?.ticks.map(({ value }) => (value as Date).toISOString().slice(0, 10)),
    ),
  ).toEqual([quarters, quarters]);
});

it('fits independent layered panels to their own dates even when a layer is empty', () => {
  const layout = compileLayer(
    {
      layer: [panels, { ...panels, mark: 'line', data: panels.data.slice(2) }],
      resolve: { scale: { x: 'independent' } },
    },
    { width: 1200, height: 420 },
  );
  expect(
    layout.facet?.panels.map(({ axes }) =>
      axes.x?.ticks.map(({ value }) => (value as Date).toISOString().slice(0, 10)),
    ),
  ).toEqual([
    ['2023-01-01', '2024-01-01'],
    ['2023-01-01', '2023-04-01'],
  ]);
});

it('keeps local year starts on y when dates mix objects and strings', () => {
  const layout = compileChart(
    {
      mark: 'point',
      data: [
        { value: 1, date: new Date(2023, 0, 1) },
        { value: 2, date: '2024-01-01T00:00:00' },
      ],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'date', type: 'temporal' },
      },
    },
    { width: 680, height: 420 },
  );
  expect(layout.axes.y?.ticks.map(({ label }) => label)).toEqual(['2023', '2024']);
});

import { expect, it } from 'vitest';
import { compileChart, validateSpec } from '../../index';

const options = { width: 660, height: 420 };
/** The published agent recipe, including its currency format. */
const recipe = {
  mark: 'bar',
  data: [
    { region: 'West', revenue: 42000 },
    { region: 'West', revenue: 38000 },
    { region: 'East', revenue: 55000 },
    { region: 'East', revenue: 48000 },
    { region: 'Central', revenue: 31000 },
    { region: 'Central', revenue: 29000 },
  ],
  encoding: {
    x: { field: 'revenue', type: 'quantitative', aggregate: 'sum', axis: { format: '$,.0f' } },
    y: { field: 'region', type: 'nominal' },
  },
  chrome: {
    title: 'East region leads in total revenue',
    source: 'Source: <your source>',
  },
};
it('reports regional totals in both accessible marks and formatted tooltips', () => {
  const before = structuredClone(recipe);
  expect(validateSpec(recipe).errors).toEqual([]);
  const layout = compileChart(recipe, options);
  expect(layout.marks.map((m) => m.aria?.label)).toEqual([
    'West: 80k',
    'East: 103k',
    'Central: 60k',
  ]);
  expect(
    [...layout.tooltipDescriptors.values()].map((t) => [t.title, t.fields.map((f) => f.value)]),
  ).toEqual([
    ['West', ['$80,000']],
    ['East', ['$103,000']],
    ['Central', ['$60,000']],
  ]);
  expect(recipe).toEqual(before);
});
it('matches a named transform with inherited channels, including the screen reader table', () => {
  const { data, encoding } = recipe;
  const nested = {
    data: { values: data },
    encoding: { y: encoding.y },
    layer: [{ encoding: { x: encoding.x }, layer: [{ mark: 'bar' }] }],
  };
  const explicit = {
    data,
    mark: 'bar',
    transform: [{ aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }], groupby: ['region'] }],
    encoding: { ...encoding, x: { type: 'quantitative', field: 'total', axis: encoding.x.axis } },
  };
  const control = compileChart(explicit, options);
  for (const input of [recipe, nested]) {
    const layout = compileChart(input, options);
    expect(layout.a11y.dataTableFallback.slice(1)).toEqual([
      [80000, 'West'],
      [103000, 'East'],
      [60000, 'Central'],
    ]);
    expect(layout.a11y.dataTableFallback[0]).toEqual([expect.stringMatching(/revenue/i), 'region']);
    expect(layout.a11y.dataTableFallback[0].join(' ')).not.toContain('__');
    expect(layout.marks.map((m) => m.aria?.label)).toEqual(control.marks.map((m) => m.aria?.label));
    expect(layout.axes.x?.ticks.map((t) => t.label)).toEqual(
      control.axes.x?.ticks.map((t) => t.label),
    );
  }
});

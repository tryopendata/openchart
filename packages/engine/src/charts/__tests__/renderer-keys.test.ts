/** Authored examples for every renderer dispatch key and internal dispatch failures. */
import { getLayoutStrategy, type Mark } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compilePreparedChart } from '../../compile/chart';
import { prepareChartSpec } from '../../compile/prepare';
import { previewSeriesSummary } from '../../compile/series-summary';
import { compileChart, registerChartRenderer } from '../../index';
import type { ChartRendererKey } from '../registry';

const name = { field: 'name', type: 'nominal' };
const group = { field: 'group', type: 'nominal' };
const value = { field: 'value', type: 'quantitative' };
const upper = { field: 'upper', type: 'quantitative' };
const horizontal = { x: value, y: name };
const vertical = { x: { ...name, type: 'ordinal' }, y: value };
const interval = { ...horizontal, x2: upper };
const parts = { theta: value, color: { ...name, scale: { range: ['#005588', '#bb4400'] } } };
const data = [
  { name: 'A', group: 'North', value: 1, upper: 2, date: '2025-01-01' },
  { name: 'B', group: 'South', value: 3, upper: 4, date: '2025-01-02' },
];
const size = { width: 640, height: 400 };

const examples = {
  errorbar: { mark: 'errorbar', encoding: interval },
  line: { mark: 'line', encoding: vertical },
  area: { mark: 'area', encoding: vertical },
  bar: { mark: 'bar', encoding: horizontal },
  'bar:vertical': { mark: 'bar', encoding: vertical },
  'bar:binned': {
    mark: 'bar',
    encoding: { x: { ...value, bin: true }, y: { aggregate: 'count' } },
  },
  'bar-mirror': { mark: { type: 'bar', mirror: true }, encoding: { ...horizontal, color: group } },
  point: { mark: 'point', encoding: { x: value, y: upper } },
  arc: { mark: 'arc', encoding: parts },
  'arc:donut': { mark: { type: 'arc', innerRadius: 30 }, encoding: parts },
  circle: { mark: 'circle', encoding: horizontal },
  lollipop: { mark: 'lollipop', encoding: horizontal },
  beeswarm: { mark: 'beeswarm', encoding: horizontal },
  text: { mark: 'text', encoding: { ...vertical, text: value } },
  rule: { mark: 'rule', encoding: { y: value } },
  tick: { mark: 'tick', encoding: horizontal },
  rect: { mark: 'rect', encoding: { x: name, y: group, color: value } },
  range: { mark: 'range', encoding: interval },
  waffle: { mark: 'waffle', encoding: parts },
  calendar: {
    mark: 'calendar',
    encoding: { x: { field: 'date', type: 'temporal' }, color: value },
  },
  parliament: { mark: 'parliament', encoding: parts },
} satisfies Record<ChartRendererKey, unknown>;

const cases = (Object.keys(examples) as ChartRendererKey[]).map((key) => ({
  key,
  example: examples[key],
}));

it.each([
  ...cases,
  { key: 'bar:binned', example: { mark: 'histogram', encoding: { x: value } } },
  { key: 'area', example: { mark: 'density', encoding: { x: value } } },
] as const)('dispatches $example.mark to $key', ({ key, example }) => {
  const spec = { ...example, data, animation: false };
  const source = structuredClone(spec);
  const mark: Mark = {
    type: 'rect',
    key,
    x: 15,
    y: 20,
    width: 25,
    height: 30,
    fill: '#003399',
    aria: { label: key, decorative: true },
    data: {},
  };
  const dispose = registerChartRenderer(key, () => [structuredClone(mark)]);
  try {
    expect(compileChart(spec, size).marks).toEqual([mark]);
    expect(spec).toEqual(source);
  } finally {
    dispose();
  }
});

it('keeps a valid filtered chart empty', () => {
  const spec = { ...examples.bar, data, transform: [{ filter: { field: 'value', gt: 5 } }] };
  expect(compileChart(spec, size).marks).toEqual([]);
});

// A broken normalization pass could leave sugar in the prepared spec. Use that
// unreachable key to exercise dispatch failures without changing the built-ins.
it.each(['unit', 'facet'])('reports the missing renderer in a prepared %s chart', (kind) => {
  const encoding = kind === 'facet' ? { ...vertical, facet: group } : vertical;
  const spec = { mark: 'area', data, encoding };
  const prepared = prepareChartSpec(spec, size);
  prepared.chartSpec.markType = 'density';
  expect(() => compilePreparedChart(spec, size, prepared)).toThrow(/invariant.*"density"/i);
});

it('reports a missing renderer while previewing a series summary', () => {
  const spec = { ...examples.area, data };
  const { chartSpec, breakpoint } = prepareChartSpec(spec, size);
  const { theme } = compileChart(spec, size);
  const renderSpec = { ...chartSpec, markType: 'density' as const };
  expect(() =>
    previewSeriesSummary(chartSpec, renderSpec, getLayoutStrategy(breakpoint), theme, size, {}),
  ).toThrow(/invariant.*"density"/i);
});

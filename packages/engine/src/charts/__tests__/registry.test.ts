/** Renderer registration, lookup and disposal through the chart compiler. */
import type { Mark } from '@opendata-ai/openchart-core';
import { afterEach, expect, it } from 'vitest';
import { clearRenderers, compileChart, getChartRenderer, registerChartRenderer } from '../../index';
import type { ChartRenderer, ChartRendererKey } from '../registry';

const category = { field: 'name', type: 'nominal' };
const value = { field: 'value', type: 'quantitative' };
const bars = {
  mark: 'bar',
  data: [
    { name: 'A', value: 1 },
    { name: 'B', value: 3 },
    { name: 'C', value: 4 },
  ],
  encoding: { x: category, y: value },
};
const size = { width: 640, height: 400 };

function draw(spec = bars) {
  return compileChart(spec, size).marks.map(({ aria }) => aria.label);
}

function marker(label: string): Mark[] {
  return [
    {
      type: 'rect',
      x: 10,
      y: 20,
      width: 30,
      height: 40,
      fill: '#ff0000',
      data: {},
      aria: { label },
    },
  ];
}

afterEach(clearRenderers);

it('restores the next live override and finally the built-in', () => {
  const first = registerChartRenderer('bar:vertical', () => marker('first'));
  const middle = registerChartRenderer('bar:vertical', () => marker('middle'));
  const last = registerChartRenderer('bar:vertical', () => marker('last'));
  expect(draw()).toEqual(['last']);
  middle();
  expect(draw()).toEqual(['last']);
  last();
  expect(draw()).toEqual(['first']);
  first();
  expect(draw()).toEqual(['A: 1', 'B: 3', 'C: 4']);
});

it('disposing an older identical renderer leaves the newer one above intervening overrides', () => {
  const same = () => marker('shared');
  const older = registerChartRenderer('bar:vertical', same);
  const between = registerChartRenderer('bar:vertical', () => marker('between'));
  const newer = registerChartRenderer('bar:vertical', same);
  older();
  older();
  expect(draw()).toEqual(['shared']);
  newer();
  expect(draw()).toEqual(['between']);
  between();
  expect(draw()).toEqual(['A: 1', 'B: 3', 'C: 4']);
});

it('keeps orientations independent and clears both overrides without losing defaults', () => {
  const horizontal = { ...bars, encoding: { x: value, y: category } };
  registerChartRenderer('bar', () => marker('horizontal'));
  registerChartRenderer('bar:vertical', () => marker('vertical'));
  expect(draw(horizontal)).toEqual(['horizontal']);
  expect(draw()).toEqual(['vertical']);
  clearRenderers();
  expect(draw(horizontal)).toEqual(['A: 1', 'B: 3', 'C: 4']);
  expect(draw()).toEqual(['A: 1', 'B: 3', 'C: 4']);
});

it('allows a renderer to delegate to the implementation retrieved before registration', () => {
  const builtin = getChartRenderer('bar:vertical');
  if (!builtin) throw new Error('Missing bar:vertical built-in');
  const disposeFirst = registerChartRenderer('bar:vertical', (...args) =>
    builtin(...args).map((mark) => ({ ...mark, aria: { label: `bar ${mark.aria.label}` } })),
  );
  const previous = getChartRenderer('bar:vertical');
  if (!previous) throw new Error('Missing bar:vertical renderer');
  const dispose = registerChartRenderer('bar:vertical', (...args) =>
    previous(...args).map((mark) => ({ ...mark, aria: { label: `Custom ${mark.aria.label}` } })),
  );
  try {
    expect(draw()).toEqual(['Custom bar A: 1', 'Custom bar B: 3', 'Custom bar C: 4']);
  } finally {
    dispose();
    disposeFirst();
  }
});

it.each([
  ['histogram', /histogram.*bar:binned.*other binned bars/],
  ['density', /density.*area.*ordinary areas/],
  ['custom', /"custom".*ChartRendererKey/],
  ['', /"".*ChartRendererKey/],
  ['toString', /"toString".*ChartRendererKey/],
  ['__proto__', /"__proto__".*ChartRendererKey/],
] as const)('rejects unsupported key "%s" and keeps lookup optional', (key, reason) => {
  expect(() => registerChartRenderer(key as ChartRendererKey, () => [])).toThrow(reason);
  expect(getChartRenderer(key)).toBeUndefined();
});

it.each([
  null,
  undefined,
  42,
  Symbol('bar'),
  ['bar'],
  Object.create(null),
])('rejects a non-string key without coercion (case %#)', (key) => {
  expect(() => registerChartRenderer(key, () => [])).toThrow(/renderer key.*string/);
  expect(getChartRenderer(key)).toBeUndefined();
});

it.each([
  null,
  undefined,
  false,
  '',
  {},
])('rejects a nonfunction without replacing a live renderer (case %#)', (renderer) => {
  registerChartRenderer('bar:vertical', () => marker('active'));
  expect(() => registerChartRenderer('bar:vertical', renderer as ChartRenderer)).toThrow(
    /bar:vertical.*function/,
  );
  expect(draw()).toEqual(['active']);
});

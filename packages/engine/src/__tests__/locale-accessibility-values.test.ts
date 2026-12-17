import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart } from '../compile';
import { fields, labels, options, rawData, rawName, rawX } from './locale-surfaces.test-support';

const rawY = { field: 'value', type: 'quantitative' } satisfies ChartSpec['encoding']['y'];

const ariaCases: Array<{ name: string; spec: ChartSpec; type: string; expected: string[] }> = [
  {
    name: 'pie',
    spec: { mark: 'arc', data: rawData, encoding: { theta: rawY, color: rawName } },
    type: 'arc',
    expected: ['A: 2469,1356 (100\u00a0%)'],
  },
  {
    name: 'lollipop',
    spec: { mark: 'lollipop', data: rawData, encoding: { x: rawX, y: rawName } },
    type: 'point',
    expected: ['A: 1234,5678'],
  },
  {
    name: 'range',
    spec: {
      mark: 'range',
      data: rawData,
      encoding: { x: rawX, x2: { field: 'upper', type: 'quantitative' }, y: rawName },
    },
    type: 'rule',
    expected: ['A: 1234,5678 to 3000,2468'],
  },
  {
    name: 'line points',
    spec: {
      mark: { type: 'line', point: true },
      data: rawData,
      encoding: { x: { ...rawX, type: 'ordinal' }, y: rawY },
    },
    type: 'point',
    expected: ['Data point: x=1234,5678, value=2469,1356'],
  },
  {
    name: 'isolated area',
    spec: {
      mark: 'area',
      data: rawData,
      encoding: { x: { ...rawX, type: 'ordinal' }, y: rawY, color: rawName },
    },
    type: 'point',
    expected: ['A: 2469,1356'],
  },
  {
    name: 'isolated interval area',
    spec: {
      mark: 'area',
      data: rawData,
      encoding: {
        x: { ...rawX, type: 'ordinal' },
        y: rawY,
        y2: { field: 'upper', type: 'quantitative' },
      },
    },
    type: 'rule',
    expected: ['Interval: 2469,1356 to 3000,2468'],
  },
  {
    name: 'scatter',
    spec: {
      mark: 'point',
      data: rawData,
      encoding: { x: rawX, y: rawY, size: { field: 'size', type: 'quantitative' } },
    },
    type: 'point',
    expected: ['Data point: x=1234,5678, value=2469,1356, size=9876,5432'],
  },
  {
    name: 'beeswarm',
    spec: {
      mark: 'beeswarm',
      data: rawData,
      encoding: { x: rawX, y: rawName, size: { field: 'size', type: 'quantitative' } },
    },
    type: 'point',
    expected: ['Data point: x=1234,5678, name=A, size=9876,5432'],
  },
  {
    name: 'errorbar',
    spec: {
      mark: 'errorbar',
      data: rawData,
      encoding: { x: rawX, x2: { field: 'upper', type: 'quantitative' }, y: rawName },
    },
    type: 'rule',
    expected: ['A: 1234,5678 to 3000,2468'],
  },
  {
    name: 'tick',
    spec: { mark: 'tick', data: rawData, encoding: { x: rawX, y: rawName } },
    type: 'tick',
    expected: ['1234,5678, A'],
  },
  {
    name: 'text',
    spec: { mark: 'text', data: rawData, encoding: { x: rawX, y: rawY, text: rawY } },
    type: 'textMark',
    expected: ['2469,1356'],
  },
  {
    name: 'rect positions',
    spec: {
      mark: 'rect',
      data: rawData,
      encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'value', type: 'nominal' } },
    },
    type: 'rect',
    expected: ['1234,5678, 2469,1356'],
  },
];

it('localizes every binned bar range and tooltip row', () => {
  const layout = compileChart(
    {
      mark: 'bar',
      locale: 'de-DE',
      data: [{ start: 1234.5, end: 2469, amount: 1234.5 }],
      encoding: {
        x: { field: 'start', type: 'quantitative', format: ',.1f' },
        x2: { field: 'end', type: 'quantitative' },
        y: { field: 'amount', type: 'quantitative', format: ',.1f' },
      },
    },
    options,
  );
  expect(layout.marks.map((mark) => mark.aria.label)).toEqual(['1.234,50 to 2.469: 1.234,50']);
  expect(fields(layout)).toEqual([
    { title: '1.234,5 – 2.469,0', fields: [{ label: 'amount', value: '1.234,5' }] },
  ]);
});

it('localizes rect color accessibility values', () => {
  const layout = compileChart(
    {
      mark: 'rect',
      locale: 'de-DE',
      data: [{ name: 'A', amount: 1234.5 }],
      encoding: {
        x: { field: 'name', type: 'nominal' },
        y: { field: 'name', type: 'nominal' },
        color: { field: 'amount', type: 'quantitative' },
      },
    },
    options,
  );
  expect(layout.marks.map((mark) => mark.aria.label)).toEqual(['A, A, amount: 1.234,50']);
});

it.each(['bar', 'column', 'mirror'] as const)('localizes %s mark accessibility values', (kind) => {
  const layout = compileChart(
    {
      mark: kind === 'mirror' ? { type: 'bar', mirror: true } : 'bar',
      locale: 'de-DE',
      data: [
        { name: 'A', value: 1234.5, series: 'One' },
        { name: 'A', value: 2469.5, series: 'Two' },
      ],
      encoding: {
        x: {
          field: kind === 'column' ? 'name' : 'value',
          type: kind === 'column' ? 'nominal' : 'quantitative',
        },
        y: {
          field: kind === 'column' ? 'value' : 'name',
          type: kind === 'column' ? 'quantitative' : 'nominal',
        },
        color: { field: 'series', type: 'nominal' },
      },
    },
    options,
  );
  expect(
    layout.marks.filter((mark) => mark.type === 'rect').map((mark) => mark.aria.label),
  ).toEqual(['A, One: 1,2k', 'A, Two: 2,5k']);
});

it('localizes pie percentage labels without parsing localized raw values', () => {
  const layout = compileChart(
    {
      mark: 'arc',
      locale: 'de-DE',
      data: [
        { name: 'A', value: 1 },
        { name: 'B', value: 2 },
      ],
      labels: { density: 'all' },
      encoding: {
        color: { field: 'name', type: 'nominal' },
        theta: { field: 'value', type: 'quantitative' },
      },
    },
    options,
  );
  expect(labels(layout)).toEqual(['B 66,7\u00a0%', 'A 33,3\u00a0%']);
});

it.each(ariaCases)('localizes raw $name aria without changing precision', ({
  spec,
  type,
  expected,
}) => {
  const layout = compileChart({ ...spec, locale: 'de-DE' }, options);
  expect(
    layout.marks
      .filter((mark) => mark.type === type && !mark.aria.decorative)
      .map((mark) => mark.aria.label),
  ).toEqual(expected);
});

it('keeps aggregate pie labels independent of localized aria and source-row values', () => {
  const spec: ChartSpec = {
    mark: 'arc',
    labels: { density: 'all', format: ',.1f' },
    data: [
      { name: 'A', value: 1234.5 },
      { name: 'A', value: 1234.5 },
      { name: 'B', value: 1234.5 },
    ],
    encoding: { theta: rawY, color: rawName },
  };
  expect(labels(compileChart({ ...spec, locale: 'de-DE' }, options))).toEqual([
    'A 2.469,0',
    'B 1.234,5',
  ]);
  expect(labels(compileChart({ ...spec, locale: 'en-US' }, options))).toEqual([
    'A 2,469.0',
    'B 1,234.5',
  ]);
});

it.each([
  {
    name: 'bar',
    spec: {
      mark: 'bar',
      data: [{ name: 12.34, value: 1234.5678 }],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'name', type: 'nominal' },
      },
    },
    type: 'rect',
    expected: ['12,34: 1,2k'],
  },
  {
    name: 'column',
    spec: {
      mark: 'bar',
      data: [{ name: 12.34, value: 1234.5678 }],
      encoding: {
        y: { field: 'value', type: 'quantitative' },
        x: { field: 'name', type: 'nominal' },
      },
    },
    type: 'rect',
    expected: ['12,34: 1,2k'],
  },
  {
    name: 'lollipop',
    spec: {
      mark: 'lollipop',
      data: [{ name: 12.34, value: 1234.5678 }],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'name', type: 'nominal' },
      },
    },
    type: 'point',
    expected: ['12,34: 1234,5678'],
  },
  {
    name: 'range',
    spec: {
      mark: 'range',
      data: [{ name: 12.34, value: 1234.5678, upper: 2469.1356 }],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        x2: { field: 'upper', type: 'quantitative' },
        y: { field: 'name', type: 'nominal' },
      },
    },
    type: 'rule',
    expected: ['12,34: 1234,5678 to 2469,1356'],
  },
  {
    name: 'pie',
    spec: {
      mark: 'arc',
      data: [{ name: 12.34, value: 1234.5678 }],
      encoding: {
        theta: { field: 'value', type: 'quantitative' },
        color: { field: 'name', type: 'nominal' },
      },
    },
    type: 'arc',
    expected: ['12,34: 1234,5678 (100\u00a0%)'],
  },
  {
    name: 'scatter',
    spec: {
      mark: 'point',
      data: [{ name: 12.34, value: 1234.5678, upper: 2469.1356 }],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'upper', type: 'quantitative' },
        color: { field: 'name', type: 'nominal' },
      },
    },
    type: 'point',
    expected: ['Data point: value=1234,5678, upper=2469,1356, name=12,34'],
  },
  {
    name: 'waffle',
    spec: {
      mark: { type: 'waffle', units: 3, columns: 3 },
      data: [{ name: 12.34, value: 1 }],
      encoding: {
        theta: { field: 'value', type: 'quantitative' },
        color: { field: 'name', type: 'nominal' },
      },
    },
    type: 'rect',
    expected: ['12,34: 3 of 3 units (100\u00a0%)'],
  },
  {
    name: 'parliament',
    spec: {
      mark: 'parliament',
      data: [{ name: 12.34, value: 1 }],
      encoding: {
        theta: { field: 'value', type: 'quantitative' },
        color: { field: 'name', type: 'nominal' },
      },
    },
    type: 'point',
    expected: ['12,34: 1 seats (100\u00a0%)'],
  },
])('localizes numeric $name categories without changing identity', ({ spec, type, expected }) => {
  const layout = compileChart({ ...spec, locale: 'de-DE' }, options);
  expect(
    layout.marks
      .filter((mark) => mark.type === type && !mark.aria.decorative)
      .map((mark) => mark.aria.label),
  ).toEqual(expected);
});

/** The week convention on encoding channels: grouping, output columns, types and layers. */
import type { TimeUnitParams } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart, compileLayer, validateSpec } from '../../index';
import { expandSpecSugar } from '../spec-sugar';

const options = { width: 660, height: 420 };
const data = ['2020-12-28', '2021-01-01', '2021-01-03', '2021-01-04'].map((date, index) => ({
  date,
  revenue: 10 * 2 ** index,
}));
const total = { field: 'revenue', type: 'quantitative', aggregate: 'sum' };

function weekly(timeUnit: 'yearweek' | TimeUnitParams, type?: string) {
  return { mark: 'bar', data, encoding: { x: { field: 'date', type, timeUnit }, y: total } };
}

function totals(spec: unknown, field: string) {
  const rects = compileChart(spec, options).marks.filter((mark) => mark.type === 'rect');
  return Object.fromEntries(rects.map(({ data: row }) => [row[field], row.__sum_revenue]));
}

it('rolls each convention up into its own bars', () => {
  expect(totals(weekly('yearweek'), 'yearweek_date')).toEqual({ '2020-W53': 70, '2021-W01': 80 });
  expect(totals(weekly({ unit: 'yearweek' }), 'yearweek_date')).toEqual({
    '2020-W53': 70,
    '2021-W01': 80,
  });
  expect(totals(weekly({ unit: 'yearweek', week: 'iso' }), 'yearweek_iso_date')).toEqual({
    '2020-W53': 70,
    '2021-W01': 80,
  });
  expect(totals(weekly({ unit: 'yearweek', week: 'sunday' }), 'yearweek_sunday_date')).toEqual({
    '2020-W52': 10,
    '2021-W00': 20,
    '2021-W01': 120,
  });
});

it('draws period starts on a time axis, inferring the type from the output form', () => {
  const timeUnit = { unit: 'yearweek', week: 'sunday', output: 'start' } as const;
  const inferred = compileChart(weekly(timeUnit), options);
  // A bar takes an interval on a temporal position only.
  const { x, y } = weekly(timeUnit).encoding;
  const spaced = { ...weekly(timeUnit), encoding: { x: { ...x, interval: 'week' }, y } };
  expect(validateSpec(spaced).errors).toEqual([]);
  expect(totals(weekly(timeUnit), 'yearweek_sunday_start_date')).toEqual({
    '2020-12-27': 30,
    '2021-01-03': 120,
  });
  expect(inferred.marks).toEqual(compileChart(weekly(timeUnit, 'temporal'), options).marks);
});

it('draws the same chart from the shorthand and the explicit transform', () => {
  const inline = weekly({ unit: 'yearweek', week: 'sunday', utc: true }, 'nominal');
  const explicit = {
    mark: 'bar',
    data,
    transform: [
      { timeUnit: 'yearweek', field: 'date', as: 'period', week: 'sunday', utc: true },
      { aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }], groupby: ['period'] },
    ],
    encoding: {
      x: { field: 'period', type: 'nominal' },
      y: { field: 'total', type: 'quantitative' },
    },
  };
  const bars = (spec: unknown) =>
    compileChart(spec, options).marks.flatMap((mark) =>
      mark.type === 'rect' ? [[mark.x, mark.y, mark.width, mark.height, mark.aria.label]] : [],
    );
  expect(bars(inline)).toHaveLength(3);
  expect(bars(inline)).toEqual(bars(explicit));
});

it('gives each convention and zone on one field its own column', () => {
  const week = (params: Omit<TimeUnitParams, 'unit'>) => ({
    field: 'date',
    type: 'nominal',
    timeUnit: { unit: 'week', ...params },
  });
  const spec = {
    mark: 'bar',
    data,
    encoding: {
      x: week({ week: 'sunday' }),
      y: { field: 'revenue', type: 'quantitative' },
      color: week({ week: 'iso' }),
      detail: week({ week: 'sunday', utc: true }),
    },
  };
  expect(expandSpecSugar(spec).transform).toEqual([
    { timeUnit: 'week', week: 'sunday', field: 'date', as: 'week_sunday_date' },
    { timeUnit: 'week', week: 'iso', field: 'date', as: 'week_iso_date' },
    { timeUnit: 'week', week: 'sunday', utc: true, field: 'date', as: 'week_sunday_utc_date' },
  ]);
  const points = compileChart(spec, options).marks.map(({ data: row }) => [
    row.revenue,
    row.week_sunday_date,
    row.week_iso_date,
  ]);
  expect(points).toEqual([
    [10, 52, 53],
    [20, 0, 53],
    [40, 1, 53],
    [80, 1, 1],
  ]);
});

it('applies an inherited convention in each nested layer', () => {
  const spec = {
    data,
    encoding: { x: { field: 'date', timeUnit: { unit: 'yearweek', week: 'sunday' } } },
    layer: [
      { mark: 'bar', encoding: { y: total } },
      { layer: [{ mark: 'point', encoding: { y: total } }] },
    ],
  };
  const layout = compileLayer(spec, options);
  expect(layout.axes.x?.ticks.map((tick) => tick.label)).toEqual([
    '2020-W52',
    '2021-W00',
    '2021-W01',
  ]);
  const rows = (type: string) =>
    layout.marks
      .filter((mark) => mark.type === type)
      .map((mark) => 'data' in mark && !Array.isArray(mark.data) && mark.data.__sum_revenue);
  expect(rows('rect')).toEqual([10, 20, 120]);
  expect(rows('point')).toEqual([10, 20, 120]);
});

it('applies a time unit to one channel of a tooltip list', () => {
  const fields = (timeUnit: 'yearweek' | TimeUnitParams) => {
    const layout = compileChart(
      {
        mark: 'bar',
        data: data.slice(0, 1),
        encoding: {
          x: { field: 'date', type: 'nominal' },
          y: { field: 'revenue', type: 'quantitative' },
          tooltip: [
            { field: 'date', type: 'nominal', timeUnit, title: 'Week' },
            { field: 'revenue', type: 'quantitative', title: 'Revenue' },
          ],
        },
      },
      options,
    );
    return [...layout.tooltipDescriptors.values()].flatMap((tooltip) =>
      tooltip.fields.map(({ label, value }) => [label, value]),
    );
  };
  expect(fields({ unit: 'yearweek', week: 'sunday' })).toEqual([
    ['Week', '2020-W52'],
    ['Revenue', '10'],
  ]);
  expect(fields('yearweek')).toEqual([
    ['Week', '2020-W53'],
    ['Revenue', '10'],
  ]);
});

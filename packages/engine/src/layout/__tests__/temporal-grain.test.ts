/** Default temporal ticks stay on the calendar period the data uses (#262). */
import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { scaleTime, scaleUtc } from 'd3-scale';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../index';
import { alignTicksToGrain, inferTemporalGrain, sharedGrain } from '../temporal-grain';

type Axis = NonNullable<NonNullable<ChartSpec['encoding']['x']>['axis']>;

function line(dates: string[], axis?: Axis): ChartSpec {
  return {
    mark: 'line',
    data: dates.map((date, i) => ({ date, value: 10 + i })),
    encoding: {
      x: { field: 'date', type: 'temporal', ...(axis ? { axis } : {}) },
      y: { field: 'value', type: 'quantitative' },
    },
  };
}

const xLabels = (spec: ChartSpec, width = 768) =>
  compileChart(spec, { width, height: 420 }).axes.x?.ticks.map((tick) => tick.label);

describe('inferTemporalGrain', () => {
  it.each([
    ['year starts', ['2022-01-01', '2024-01-01'], 'year'],
    ['quarter starts', ['2024-01-01', '2024-04-01', '2024-10-01'], 'quarter'],
    ['month starts', ['2024-01-01', '2024-02-01'], 'month'],
    ['year ends', ['2022-12-31', '2023-12-31'], undefined],
    ['days', ['2024-01-01', '2024-01-02'], undefined],
    ['a time inside the first day', ['2024-01-01T06:00:00Z'], undefined],
    ['nothing', [], undefined],
    ['only invalid values', [null, 'soon', undefined], undefined],
  ] as const)('reads %s', (_name, values, grain) => {
    expect(inferTemporalGrain(values, 'utc')).toBe(grain);
  });

  it('skips missing and invalid values', () => {
    expect(inferTemporalGrain(['2022-01-01', null, 'soon', '2023-01-01'], 'utc')).toBe('year');
  });

  it('reads midnight in the zone of the scale', () => {
    const local = [new Date(2022, 0, 1), new Date(2023, 0, 1)];
    expect(inferTemporalGrain(local, 'time')).toBe('year');
    const utc = [new Date(Date.UTC(2022, 0, 1, 12)), new Date(Date.UTC(2023, 0, 1, 12))];
    expect(inferTemporalGrain(utc, 'utc')).toBeUndefined();
  });
});

describe('sharedGrain', () => {
  it.each([
    [['year', 'month'], 'month'],
    [['year', 'quarter'], 'quarter'],
    [['year', undefined], undefined],
    [['year'], 'year'],
    [[], undefined],
  ] as const)('%j shares %s', (grains, shared) => {
    expect(sharedGrain(grains)).toBe(shared);
  });
});

describe('alignTicksToGrain', () => {
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

  it('keeps ticks that already sit on the grain', () => {
    const scale = scaleUtc().domain([day('1980-01-01'), day('2020-01-01')]);
    const raw = [day('1980-01-01'), day('2000-01-01'), day('2020-01-01')];
    expect(alignTicksToGrain(scale, 'utc', 'year', raw)).toEqual(raw);
  });

  it('replaces finer ticks with one per period', () => {
    const scale = scaleUtc().domain([day('2023-01-01'), day('2024-01-01')]);
    const raw = [day('2023-01-01'), day('2023-07-01'), day('2024-01-01')];
    expect(alignTicksToGrain(scale, 'utc', 'year', raw)).toEqual([
      day('2023-01-01'),
      day('2024-01-01'),
    ]);
  });

  it('keeps the finer ticks when the domain holds under two period starts', () => {
    const scale = scaleUtc().domain([day('2023-02-01'), day('2023-11-01')]);
    const raw = [day('2023-04-01'), day('2023-07-01'), day('2023-10-01')];
    expect(alignTicksToGrain(scale, 'utc', 'year', raw)).toEqual(raw);
  });

  it('uses local period starts on a local scale', () => {
    const start = new Date(2023, 0, 1);
    const end = new Date(2024, 0, 1);
    const scale = scaleTime().domain([start, end]);
    expect(alignTicksToGrain(scale, 'time', 'year', [start, new Date(2023, 6, 1), end])).toEqual([
      start,
      end,
    ]);
  });
});

describe('default temporal ticks', () => {
  it.each([
    [
      ['2023-01-01', '2024-01-01'],
      ['2023', '2024'],
    ],
    [
      ['2022-01-01', '2023-01-01', '2024-01-01'],
      ['2022', '2023', '2024'],
    ],
  ])('labels annual data %j by year at every width', (dates, labels) => {
    for (const width of [390, 768, 1200]) expect(xLabels(line(dates), width)).toEqual(labels);
  });

  it.each([
    ['quarters', ['2024-01-01', '2024-04-01', '2024-07-01']],
    ['months', ['2024-01-01', '2024-02-01', '2024-03-01']],
    ['two months', ['2024-01-01', '2024-02-01']],
  ])('puts one tick on each of the %s', (_name, dates) => {
    const ticks = compileChart(line(dates), { width: 1200, height: 420 }).axes.x?.ticks ?? [];
    expect(ticks.map((tick) => (tick.value as Date).toISOString().slice(0, 10))).toEqual(dates);
  });

  it('spaces a long annual series as before', () => {
    const dates = Array.from({ length: 41 }, (_, i) => `${1980 + i}-01-01`);
    expect(xLabels(line(dates))).toEqual([
      '1980',
      '1985',
      '1990',
      '1995',
      '2000',
      '2005',
      '2010',
      '2015',
      '2020',
    ]);
  });

  it('leaves year-end data on the ticks it had', () => {
    const labels = xLabels(line(['2022-12-31', '2023-12-31'])) ?? [];
    expect(labels.length).toBeGreaterThan(2);
  });

  it('lets an authored tick count ask for finer ticks', () => {
    const labels = xLabels(line(['2023-01-01', '2024-01-01'], { tickCount: 5 })) ?? [];
    expect(labels.length).toBeGreaterThan(2);
  });

  it('lets authored values ask for finer ticks', () => {
    const values = ['2023-01-01', '2023-07-01', '2024-01-01'];
    expect(xLabels(line(['2023-01-01', '2024-01-01'], { values }))).toHaveLength(3);
  });

  it('ignores the date of a reference line', () => {
    const spec: ChartSpec = {
      ...line(['2023-01-01', '2024-01-01']),
      annotations: [{ type: 'refline', x: '2024-07-15', label: 'Change' }],
    };
    expect(xLabels(spec)).toEqual(['2023', '2024']);
  });
});

describe('axes shared by several specs', () => {
  const layer = (second: string[]): LayerSpec => ({
    layer: [line(['2023-01-01', '2024-01-01']), { ...line(second), mark: 'point' }],
  });
  const dates = (spec: LayerSpec) =>
    compileLayer(spec, { width: 1200, height: 420 }).axes.x?.ticks.map((tick) =>
      (tick.value as Date).toISOString().slice(0, 10),
    ) ?? [];

  it('takes the finest grain of the layers', () => {
    const monthly = dates(layer(['2023-01-01', '2023-02-01', '2023-03-01']));
    expect(monthly.length).toBeGreaterThan(2);
    expect(monthly.every((date) => date.endsWith('-01'))).toBe(true);
  });

  it('keeps yearly ticks when every layer is annual', () => {
    expect(dates(layer(['2023-01-01', '2024-01-01']))).toEqual(['2023-01-01', '2024-01-01']);
  });

  it('ignores a layer whose dates are all missing', () => {
    const undated: ChartSpec = { ...line([]), mark: 'point', data: [{ date: null, value: 22 }] };
    const spec: LayerSpec = { layer: [line(['2023-01-01', '2024-01-01']), undated] };
    expect(dates(spec)).toEqual(['2023-01-01', '2024-01-01']);
  });

  it('has no grain when one layer is daily', () => {
    const daily = dates(layer(['2023-01-01', '2023-03-14']));
    expect(daily.length).toBeGreaterThan(2);
  });

  it('gives facet panels the grain of the full data', () => {
    const spec: ChartSpec = {
      mark: 'point',
      data: [
        { date: '2023-01-01', value: 1, group: 'A' },
        { date: '2024-01-01', value: 2, group: 'B' },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative' },
        facet: { field: 'group', type: 'nominal', columns: 2 },
      },
    };
    const layout = compileChart(spec, { width: 1200, height: 420 });
    expect(layout.facet?.panels.map((panel) => panel.axes.x?.ticks.map((t) => t.label))).toEqual([
      ['2023', '2024'],
      ['2023', '2024'],
    ]);
  });
});

describe('facet panels', () => {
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

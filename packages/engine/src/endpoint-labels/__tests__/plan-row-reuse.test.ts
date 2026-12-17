/**
 * Endpoint rows prepared once per layout plan must leave every compiled
 * result unchanged: plot bounds, label text, order and the legend controls.
 * Expected values were recorded from the implementation that prepared the
 * rows afresh on every fit attempt.
 */
import type {
  ChartLayout,
  ChartSpec,
  CompileOptions,
  LayerSpec,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';

const markets = ['North', 'South', 'East', 'West', 'Central', 'Coastal'];
const daily = Array.from({ length: markets.length * 120 }, (_, index) => ({
  market: markets[index % markets.length],
  date: new Date(Date.UTC(2024, 0, 1 + Math.floor(index / markets.length))).toISOString(),
  change: Math.round(((index % markets.length) * 2.5 + Math.sin(index / 37)) * 100) / 100,
}));
const dailyEncoding: ChartSpec['encoding'] = {
  x: { field: 'date', type: 'temporal' },
  y: { field: 'change', type: 'quantitative' },
  color: { field: 'market', type: 'nominal' },
};
const sixMarkets = (overrides: Partial<ChartSpec> = {}): ChartSpec => ({
  mark: 'line',
  data: daily,
  encoding: dailyEncoding,
  chrome: { title: 'Six markets', subtitle: 'Daily change' },
  endpointLabels: { content: 'label value' },
  ...overrides,
});

// Two series observed at different times of day, so each label carries its own time.
const intraday = [
  { series: 'Rates', at: '2024-03-01T09:00:00Z', v: 4.25 },
  { series: 'Rates', at: '2024-03-01T15:30:00Z', v: 4.125 },
  { series: 'Yield', at: '2024-03-01T09:00:00Z', v: 3.9 },
  { series: 'Yield', at: '2024-03-01T12:00:00Z', v: 3.95 },
];
const regionsWithGaps = [
  { year: '2019', region: 'Alpha', v: 3 },
  { year: '2020', region: 'Alpha', v: 4 },
  { year: '2021', region: 'Alpha', v: null },
  { year: '2019', region: 'Beta', v: 2 },
  { year: '2020', region: 'Beta', v: null },
  { year: '2021', region: 'Beta', v: 5 },
  { year: '2019', region: 'Gamma', v: 1 },
  { year: '2020', region: 'Gamma', v: 2 },
  { year: '2021', region: 'Gamma', v: 2.5 },
];
const stackedBands = ['2019', '2020', '2021', '2022'].flatMap((year, index) => [
  { year, region: 'Alpha', v: 3 + index },
  { year, region: 'Beta', v: year === '2020' ? null : 2 + index },
  { year, region: 'Gamma', v: 1 + index / 2 },
]);
const regionEncoding: ChartSpec['encoding'] = {
  x: { field: 'year', type: 'ordinal' },
  y: { field: 'v', type: 'quantitative' },
  color: { field: 'region', type: 'nominal' },
};
const stackedEncoding: ChartSpec['encoding'] = {
  ...regionEncoding,
  y: { field: 'v', type: 'quantitative', stack: 'zero' },
};

/** Plot rect, endpoint entries, legend controls and mark series order, rounded to 0.01 px. */
function observable(layout: ChartLayout) {
  const round = (value: number) => Math.round(value * 100) / 100;
  const { x, y, width, height } = layout.area;
  return {
    area: [x, y, width, height].map(round),
    entries: (layout.endpointLabels?.entries ?? []).map((entry) => [
      entry.seriesKey,
      entry.labelLines.join('|'),
      entry.value,
      entry.date ?? null,
      round(entry.labelY),
    ]),
    legend: (layout.legend?.entries ?? []).map((entry) => [entry.label, entry.active ?? null]),
    series: [...new Set(layout.marks.map((mark) => mark.seriesKey).filter(Boolean))],
  };
}

type Observable = ReturnType<typeof observable>;

/**
 * Compile options carrying the v9 type sizes and title weight the recorded
 * geometry was measured with. Options win over spec themes per leaf.
 */
function v9Typography(size: { width: number; height: number }, axisTick = 12): CompileOptions {
  return {
    ...size,
    theme: {
      fonts: { sizes: { subtitle: 14, axisTick } },
      chrome: { title: { fontWeight: 600 } },
    },
  };
}
const SIX_SERIES = ['North', 'South', 'East', 'West', 'Central', 'Coastal'];

const cases: Array<[string, () => ChartLayout, Observable]> = [
  [
    'a 200px column keeps every name and value on the promoted defaults',
    () => compileChart(sixMarkets(), { width: 200, height: 320 }),
    {
      area: [11, 45, 45.78, 199.4],
      entries: [
        ['North', 'North 0.43', '', null, 218.89],
        ['South', 'South 2.96', '', null, 185.26],
        ['East', 'East 5.48', '', null, 151.76],
        ['West', 'West 8.00', '', null, 118.26],
        ['Central', 'Central 10.53', '', null, 84.63],
        ['Coastal', 'Coastal 13.05', '', null, 51.13],
      ],
      legend: [],
      series: SIX_SERIES,
    },
  ],
  [
    'a short plot hands identification to the legend on the promoted defaults',
    () => compileChart(sixMarkets(), { width: 680, height: 230 }),
    {
      area: [17, 76, 646, 76.4],
      entries: [],
      legend: SIX_SERIES.map((name) => [name, true]),
      series: SIX_SERIES,
    },
  ],
  [
    'a 200px column keeps every name and value',
    () => compileChart(sixMarkets(), v9Typography({ width: 200, height: 320 })),
    {
      area: [11, 44, 45.78, 201.4],
      entries: [
        ['North', 'North 0.43', '', null, 219.7],
        ['South', 'South 2.96', '', null, 185.73],
        ['East', 'East 5.48', '', null, 151.9],
        ['West', 'West 8.00', '', null, 118.06],
        ['Central', 'Central 10.53', '', null, 84.09],
        ['Coastal', 'Coastal 13.05', '', null, 50.26],
      ],
      legend: [],
      series: SIX_SERIES,
    },
  ],
  [
    'a 330px phone with 14px ticks',
    () => compileChart(sixMarkets(), v9Typography({ width: 330, height: 360 }, 14)),
    {
      area: [13, 98.1, 171.78, 177.3],
      entries: [
        ['North', 'North 0.43', '', null, 252],
        ['South', 'South 2.96', '', null, 222.09],
        ['East', 'East 5.48', '', null, 192.31],
        ['West', 'West 8.00', '', null, 162.52],
        ['Central', 'Central 10.53', '', null, 132.62],
        ['Coastal', 'Coastal 13.05', '', null, 102.83],
      ],
      legend: [],
      series: SIX_SERIES,
    },
  ],
  [
    'both ends reserve a mirrored column',
    () =>
      compileChart(
        sixMarkets({ endpointLabels: { ends: 'both', content: 'label value' } }),
        v9Typography({ width: 680, height: 400 }),
      ),
    {
      area: [155.22, 113.2, 369.56, 198.2],
      entries: [
        ['North', 'North 0.43', '', null, 286],
        ['South', 'South 2.96', '', null, 252.58],
        ['East', 'East 5.48', '', null, 219.28],
        ['West', 'West 8.00', '', null, 185.98],
        ['Central', 'Central 10.53', '', null, 152.55],
        ['Coastal', 'Coastal 13.05', '', null, 119.25],
      ],
      legend: [],
      series: SIX_SERIES,
    },
  ],
  [
    'a short plot hands identification to the legend',
    () => compileChart(sixMarkets(), v9Typography({ width: 680, height: 230 })),
    {
      area: [17, 75, 646, 78.4],
      entries: [],
      legend: SIX_SERIES.map((name) => [name, true]),
      series: SIX_SERIES,
    },
  ],
  [
    'unequal intraday endpoints keep their own times',
    () =>
      compileChart(
        {
          mark: 'line',
          data: intraday,
          encoding: {
            x: { field: 'at', type: 'temporal', scale: { type: 'utc' } },
            y: { field: 'v', type: 'quantitative' },
            color: { field: 'series', type: 'nominal' },
          },
          endpointLabels: { content: 'label value' },
        },
        v9Typography({ width: 480, height: 300 }),
      ),
    {
      area: [19, 47, 323.3, 172.4],
      entries: [
        ['Rates', 'Rates 4.13', '', '15:30', 102.07],
        ['Yield', 'Yield 3.95', '', 'Mar 01 12:00', 178.15],
      ],
      legend: [],
      series: ['Rates', 'Yield'],
    },
  ],
  [
    'line gaps',
    () =>
      compileChart(
        { mark: 'line', data: regionsWithGaps, encoding: regionEncoding, endpointLabels: true },
        v9Typography({ width: 480, height: 300 }),
      ),
    {
      area: [19, 47, 345.46, 172.4],
      entries: [
        ['Alpha', 'Alpha', '', null, 83.6],
        ['Gamma', 'Gamma', '', null, 148.25],
      ],
      legend: [],
      series: ['Alpha', 'Beta', 'Gamma'],
    },
  ],
  [
    'stacked areas skip the x with a gap',
    () =>
      compileChart(
        { mark: 'area', data: stackedBands, encoding: stackedEncoding, endpointLabels: true },
        v9Typography({ width: 480, height: 300 }),
      ),
    {
      area: [19, 47, 345.46, 172.4],
      entries: [
        ['Alpha', 'Alpha', '6.0', null, 175.96],
        ['Beta', 'Beta', '5.0', null, 108.23],
        ['Gamma', 'Gamma', '2.5', null, 62.05],
      ],
      legend: [],
      series: ['Alpha', 'Beta', 'Gamma'],
    },
  ],
  [
    'stacked highlight labels only the highlighted band',
    () =>
      compileChart(
        {
          mark: 'area',
          data: stackedBands,
          encoding: {
            ...stackedEncoding,
            color: { field: 'region', type: 'nominal', highlight: ['Beta'] },
          },
          endpointLabels: true,
        },
        v9Typography({ width: 480, height: 300 }),
      ),
    {
      area: [19, 47, 365.92, 172.4],
      entries: [['Beta', 'Beta', '5', null, 178.15]],
      legend: [],
      series: ['Alpha', 'Gamma', 'Beta'],
    },
  ],
  [
    'hidden series',
    () =>
      compileChart(
        sixMarkets({ hiddenSeries: ['South', 'West'] }),
        v9Typography({ width: 680, height: 400 }),
      ),
    {
      area: [23, 113.2, 501.78, 198.2],
      entries: [
        ['North', 'North 0.43', '', null, 286],
        ['East', 'East 5.48', '', null, 219.28],
        ['Central', 'Central 10.53', '', null, 152.55],
        ['Coastal', 'Coastal 13.05', '', null, 119.25],
      ],
      legend: [],
      series: ['North', 'East', 'Central', 'Coastal'],
    },
  ],
  [
    'line highlight draws the highlighted series last',
    () =>
      compileChart(
        sixMarkets({
          encoding: {
            ...dailyEncoding,
            color: { field: 'market', type: 'nominal', highlight: ['East'] },
          },
        }),
        v9Typography({ width: 680, height: 400 }),
      ),
    {
      area: [23, 113.2, 501.78, 198.2],
      entries: [
        ['North', 'North 0.43', '', null, 286],
        ['South', 'South 2.96', '', null, 252.58],
        ['West', 'West 8.00', '', null, 185.98],
        ['Central', 'Central 10.53', '', null, 152.55],
        ['Coastal', 'Coastal 13.05', '', null, 119.25],
        ['East', 'East 5.48', '', null, 219.28],
      ],
      legend: [],
      series: ['North', 'South', 'West', 'Central', 'Coastal', 'East'],
    },
  ],
  [
    'a clipped y domain falls back to names only',
    () =>
      compileChart(
        sixMarkets({
          encoding: {
            ...dailyEncoding,
            y: { field: 'change', type: 'quantitative', scale: { domain: [0, 9], clip: true } },
          },
        }),
        v9Typography({ width: 680, height: 400 }),
      ),
    {
      area: [23, 113.2, 542.01, 198.2],
      entries: [
        ['North', 'North', '', null, 289.15],
        ['South', 'South', '', null, 239.71],
        ['East', 'East', '', null, 184.22],
        ['West', 'West', '', null, 135.45],
        ['Central', 'Central', '', null, 113.2],
      ],
      legend: [],
      series: ['North', 'South', 'East', 'West', 'Central'],
    },
  ],
  [
    'independent layers label their own series',
    () =>
      compileLayer(
        {
          layer: [
            { mark: 'line', data: regionsWithGaps, encoding: regionEncoding, endpointLabels: true },
            {
              mark: 'line',
              data: intraday.map((row) => ({
                year: String(row.v > 4 ? 2020 : 2021),
                region: row.series,
                v: row.v,
              })),
              encoding: regionEncoding,
              endpointLabels: true,
            },
          ],
        } as LayerSpec,
        v9Typography({ width: 480, height: 300 }),
      ),
    {
      area: [19, 47, 345.46, 172.4],
      entries: [
        ['Alpha', 'Alpha', '', null, 100.46],
        ['Gamma', 'Gamma', '', null, 148.25],
        ['Rates', 'Rates', '', null, 78.21],
        ['Yield', 'Yield', '', null, 122.71],
      ],
      legend: [],
      series: ['Alpha', 'Beta', 'Gamma', 'Rates', 'Yield'],
    },
  ],
];

describe('endpoint rows prepared once per layout plan', () => {
  it.each(cases)('%s', (_name, compile, expected) => {
    expect(observable(compile())).toEqual(expected);
  });

  it('measures each compile with its own locale', () => {
    const layout = compileChart(sixMarkets({ theme: { locale: 'de-DE' } }), {
      width: 680,
      height: 400,
    });
    expect(observable(layout).entries.map(([, text]) => text)).toEqual([
      'North 0,43',
      'South 2,96',
      'East 5,48',
      'West 8,00',
      'Central 10,53',
      'Coastal 13,05',
    ]);
  });

  it('prepares rows for a changed input instead of reusing the previous compile', () => {
    // Six names are too tall for a 230px chart and yield to the legend; two fit.
    // Rows carried over from the first compile would demote the second as well.
    const size = v9Typography({ width: 680, height: 230 });
    const crowded = compileChart(sixMarkets(), size);
    const twoMarkets = daily.filter((row) => row.market === 'North' || row.market === 'South');
    const sparse = compileChart(sixMarkets({ data: twoMarkets }), size);
    expect(observable(crowded).legend).toEqual(SIX_SERIES.map((name) => [name, true]));
    expect(observable(sparse)).toEqual({
      area: [17, 80.9, 531.97, 72.5],
      entries: [
        ['North', 'North 0.43', '', null, 123.86],
        ['South', 'South 2.96', '', null, 83.1],
      ],
      legend: [],
      series: ['North', 'South'],
    });
  });
});

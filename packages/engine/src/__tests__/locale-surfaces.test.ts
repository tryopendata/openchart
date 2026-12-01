import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileBarList, compileChart, compileLayer, compileTable } from '../compile';
import { resolveCompileTheme } from '../compile/chart';
import { normalizeSpec } from '../compiler';
import { buildReaderSliceIndex } from '../design/reader-slices';
import { formatEndpointValue } from '../endpoint-labels/format';
import { predictEndpointLabelsWidth } from '../endpoint-labels/predict';
import { computeAxes } from '../layout/axes';
import { computeScales } from '../layout/scales';

const options = { width: 680, height: 400 };
const data = [
  { date: '2024-03-01', amount: 1234.5 },
  { date: '2024-04-01', amount: 2469 },
];
const temporal: ChartSpec = {
  mark: 'line',
  data,
  locale: 'de-DE',
  encoding: {
    x: {
      field: 'date',
      type: 'temporal',
      axis: { values: data.map((row) => row.date), format: '%B' },
    },
    y: {
      field: 'amount',
      type: 'quantitative',
      format: ',.1f',
      axis: { values: [1234.5, 2469], format: ',.1f' },
    },
  },
};
const fields = (layout: ReturnType<typeof compileChart>) =>
  [...layout.tooltipDescriptors.values()].map((tip) => ({
    title: tip.title,
    fields: tip.fields.map(({ label, value }) => ({ label, value })),
  }));
const labels = (layout: ReturnType<typeof compileChart>) =>
  layout.marks.flatMap((mark) => ('label' in mark && mark.label ? [mark.label.text] : []));

describe('locale on chart surfaces', () => {
  it('draws all authored temporal x ticks in German', () => {
    expect(compileChart(temporal, options).axes.x?.ticks.map((t) => t.label)).toEqual([
      'März',
      'April',
    ]);
  });
  it('draws all authored numeric y ticks with German separators', () => {
    expect(compileChart(temporal, options).axes.y?.ticks.map((t) => t.label)).toEqual([
      '1.234,5',
      '2.469,0',
    ]);
  });
  it('localizes every accessibility data table row', () => {
    expect(compileChart(temporal, options).a11y.dataTableFallback).toEqual([
      ['date', 'amount'],
      ['März 2024', '1234,5'],
      ['Apr. 2024', '2469'],
    ]);
  });
  it('keeps the complete generated alt text in English with US numbers', () => {
    const spec = {
      ...temporal,
      data: [
        { date: '2020-03-01', amount: 1234.5 },
        { date: '2024-04-01', amount: 2469 },
      ],
    };
    expect(compileChart(spec, options).a11y.altText).toBe(
      compileChart({ ...spec, locale: 'en-US' }, options).a11y.altText,
    );
  });
  it('localizes every tooltip title and explicit field', () => {
    const layout = compileChart(
      {
        ...temporal,
        mark: 'point',
        encoding: {
          ...temporal.encoding,
          tooltip: [
            { field: 'date', type: 'temporal', format: '%B' },
            { field: 'amount', type: 'quantitative', format: ',.1f' },
          ],
        },
      },
      options,
    );
    expect(fields(layout)).toEqual([
      {
        title: 'März 2024',
        fields: [
          { label: 'date', value: 'März' },
          { label: 'amount', value: '1.234,5' },
        ],
      },
      {
        title: 'Apr. 2024',
        fields: [
          { label: 'date', value: 'April' },
          { label: 'amount', value: '2.469,0' },
        ],
      },
    ]);
  });
  it.each(['bar', 'lollipop', 'range'] as const)('localizes %s value labels', (mark) => {
    const layout = compileChart(
      {
        mark,
        locale: 'de-DE',
        data: [{ name: 'A', amount: 1234.5, end: 2469 }],
        labels: { density: 'all', format: ',.1f' },
        encoding: {
          x: { field: 'amount', type: 'quantitative' },
          y: { field: 'name', type: 'nominal' },
          ...(mark === 'range' ? { x2: { field: 'end', type: 'quantitative' as const } } : {}),
        },
      },
      options,
    );
    expect(labels(layout)).toEqual(mark === 'range' ? ['1.234,5', '2.469,0'] : ['1.234,5']);
  });
  it('localizes column value labels', () => {
    expect(
      labels(
        compileChart(
          {
            mark: 'bar',
            locale: 'de-DE',
            data: [{ name: 'A', amount: 1234.5 }],
            labels: { density: 'all', format: ',.1f' },
            encoding: {
              x: { field: 'name', type: 'nominal' },
              y: { field: 'amount', type: 'quantitative' },
            },
          },
          options,
        ),
      ),
    ).toEqual(['1.234,5']);
  });
  it.each([0, 0.5])('localizes arc labels with innerRadius %s', (innerRadius) => {
    expect(
      labels(
        compileChart(
          {
            mark: { type: 'arc', innerRadius },
            locale: 'de-DE',
            data: [{ name: 'A', amount: 1234.5 }],
            labels: { density: 'all', format: ',.1f' },
            encoding: {
              color: { field: 'name', type: 'nominal' },
              theta: { field: 'amount', type: 'quantitative' },
            },
          },
          options,
        ),
      ),
    ).toEqual(['A 1.234,5']);
  });
  it.each([
    'quantitative',
    'temporal',
  ] as const)('localizes authored %s mark descriptions', (type) => {
    const layout = compileChart(
      {
        ...temporal,
        mark: 'point',
        encoding: {
          ...temporal.encoding,
          description: {
            field: type === 'temporal' ? 'date' : 'amount',
            type,
            format: type === 'temporal' ? '%B' : ',.1f',
          },
        },
      },
      options,
    );
    expect(
      layout.marks.filter((mark) => mark.type === 'point').map((mark) => mark.authoredDescription),
    ).toEqual(type === 'temporal' ? ['März', 'April'] : ['1.234,5', '2.469,0']);
  });
  it('localizes endpoint values at both ends', () => {
    const layout = compileChart(
      {
        ...temporal,
        data: ['A', 'B'].flatMap((series) => data.map((row) => ({ ...row, series }))),
        encoding: { ...temporal.encoding, color: { field: 'series', type: 'nominal' } },
        endpointLabels: { show: true, ends: 'both', format: ',.1f' },
      },
      options,
    );
    expect([
      layout.endpointLabels?.leading?.map((entry) => entry.value),
      layout.endpointLabels?.entries.map((entry) => entry.value),
    ]).toEqual([
      ['1.234,5', '1.234,5'],
      ['2.469,0', '2.469,0'],
    ]);
  });
  it('localizes the complete continuous legend tick list', () => {
    const layout = compileChart(
      {
        mark: 'rect',
        locale: 'de-DE',
        data: [
          { name: 'A', value: 1000 },
          { name: 'B', value: 1500 },
        ],
        encoding: {
          x: { field: 'name', type: 'nominal' },
          y: { field: 'name', type: 'nominal' },
          color: {
            field: 'value',
            type: 'quantitative',
            format: ',.1f',
            scale: { type: 'threshold', domain: [1234.5] },
          },
        },
      },
      options,
    );
    if (layout.legend.type !== 'continuous') throw new Error('Expected continuous legend');
    expect(layout.legend.ticks.map((t) => t.label)).toEqual(['1.234,5']);
  });
  it('localizes the complete size legend label list', () => {
    const layout = compileChart(
      {
        ...temporal,
        mark: 'point',
        encoding: {
          ...temporal.encoding,
          x: { field: 'amount', type: 'quantitative' },
          size: {
            field: 'amount',
            type: 'quantitative',
            format: ',.1f',
            scale: { domain: [0, 1234.5] },
          },
        },
      },
      options,
    );
    const legend = layout.legends.find((legend) => legend.type === 'size');
    expect(legend?.type === 'size' ? legend.circles.map((c) => c.label) : undefined).toEqual([
      '1.234,5',
      '200,0',
    ]);
  });
  it('localizes faceted axes, labels, tooltips and descriptions', () => {
    const layout = compileChart(
      {
        ...temporal,
        mark: 'bar',
        data: [{ name: 'A', amount: 1234.5, panel: 'One' }],
        labels: { density: 'all', format: ',.1f' },
        encoding: {
          x: { field: 'name', type: 'nominal' },
          y: temporal.encoding.y,
          facet: { field: 'panel', type: 'nominal' },
          description: { field: 'amount', type: 'quantitative', format: ',.1f' },
        },
      },
      options,
    );
    expect(
      layout.facet?.panels.map((panel) => ({
        ticks: panel.axes.y?.ticks.map((t) => t.label),
        labels: panel.marks.flatMap((m) => ('label' in m && m.label ? [m.label.text] : [])),
        descriptions: panel.marks.map((m) => m.authoredDescription),
      })),
    ).toEqual([{ ticks: ['1.234,5', '2.469,0'], labels: ['1.234,5'], descriptions: ['1.234,5'] }]);
  });
  it('localizes independent layer axes', () => {
    const layout = compileLayer(
      {
        locale: 'de-DE',
        data,
        encoding: { x: temporal.encoding.x },
        resolve: { scale: { y: 'independent' } },
        layer: [
          { mark: 'line', encoding: { y: temporal.encoding.y } },
          { mark: 'line', encoding: { y: temporal.encoding.y } },
        ],
      },
      options,
    );
    expect([
      layout.axes.y?.ticks.map((t) => t.label),
      layout.axes.y2?.ticks.map((t) => t.label),
    ]).toEqual([
      ['1.234,5', '2.469,0'],
      ['1.234,5', '2.469,0'],
    ]);
  });
  it('localizes reader slice values', () => {
    const layout = compileChart(temporal, options);
    const index = buildReaderSliceIndex(temporal, layout, { revision: 'test' });
    expect(
      index.panels.flatMap((panel) =>
        panel.slices.map((slice) => ({
          name: slice.xLabel,
          values: slice.members.map((m) => m.formattedValue),
        })),
      ),
    ).toEqual([
      { name: 'März 2024', values: ['1.234,5'] },
      { name: 'Apr. 2024', values: ['2.469,0'] },
    ]);
  });
});

const table = {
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
it('localizes every table cell', () => {
  expect(
    compileTable(table, options).rows.map((row) => row.cells.map((cell) => cell.formattedValue)),
  ).toEqual([
    ['1.234,5', 'März'],
    ['2.469,0', 'April'],
  ]);
});
it('localizes the complete totals row', () => {
  expect(compileTable(table, options).totalRow?.cells.map((cell) => cell.formattedValue)).toEqual([
    '3.703,5',
    '',
  ]);
});
it.each(['1.234,5', 'März'])('searches localized cells for %s', (search) => {
  expect(
    compileTable(table, { ...options, search }).rows.map((row) =>
      row.cells.map((cell) => cell.formattedValue),
    ),
  ).toEqual([['1.234,5', 'März']]);
});
it('localizes all bar list values and tooltip rows', () => {
  const layout = compileBarList(
    {
      type: 'barlist',
      locale: 'de-DE',
      data: [{ name: 'A', amount: 1234.5 }],
      encoding: {
        label: { field: 'name', type: 'nominal' },
        value: { field: 'amount', type: 'quantitative', format: ',.1f' },
      },
    },
    options,
  );
  expect(layout.rows.map((row) => row.formattedValue)).toEqual(['1.234,5']);
});
it.each(['', 'xx-YY'])('falls back completely for unsupported locale %j', (locale) => {
  const warnings: string[] = [];
  const layout = compileChart(
    { ...temporal, locale },
    { ...options, onWarn: (message) => warnings.push(message) },
  );
  expect({
    x: layout.axes.x?.ticks.map((t) => t.label),
    y: layout.axes.y?.ticks.map((t) => t.label),
    warnings,
  }).toEqual({
    x: ['March', 'April'],
    y: ['1,234.5', '2,469.0'],
    warnings: [
      `locale "${locale}" is not supported; using en-US. Supported: en-US, en-GB, de-DE, fr-FR, es-ES, pt-BR, pt-PT, it-IT, nl-NL`,
    ],
  });
});
it('falls back for a malformed options theme locale', () => {
  const malformed = JSON.parse('{"locale":42}');
  const layout = compileChart({ ...temporal, locale: undefined }, { ...options, theme: malformed });
  expect([
    layout.axes.x?.ticks.map((t) => t.label),
    layout.axes.y?.ticks.map((t) => t.label),
  ]).toEqual([
    ['March', 'April'],
    ['1,234.5', '2,469.0'],
  ]);
});
it('preserves invalid field placeholders under German', () => {
  const invalid = {
    ...table,
    totalRow: false,
    data: [
      { amount: null, date: null },
      { amount: NaN, date: 'not-a-date' },
    ],
  };
  const rows = (locale: string) =>
    compileTable({ ...invalid, locale }, options).rows.map((row) =>
      row.cells.map((c) => c.formattedValue),
    );
  expect(rows('de-DE')).toEqual([
    ['', ''],
    ['NaN', 'not-a-date'],
  ]);
  expect(rows('de-DE')).toEqual(rows('en-US'));
});
it('keeps explicit en-US chart and table output byte-identical to defaults', () => {
  const chart = (locale?: string) => compileChart({ ...temporal, locale }, options);
  const rendered = (layout: ReturnType<typeof compileChart> | ReturnType<typeof compileTable>) =>
    JSON.stringify(layout, (key, value) => (key === '_authored' ? undefined : value));
  expect(rendered(chart('en-US'))).toBe(rendered(chart()));
  expect(rendered(compileTable({ ...table, locale: 'en-US' }, options))).toBe(
    rendered(compileTable({ ...table, locale: undefined }, options)),
  );
});

it('localizes the full calendar month and weekday label lists', () => {
  const layout = compileChart(
    {
      mark: 'calendar',
      locale: 'de-DE',
      data: [{ date: '2024-03-01', value: 1234.5 }],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        color: { field: 'value', type: 'quantitative' },
      },
    },
    { width: 1200, height: 400 },
  );
  expect(layout.marks.flatMap((mark) => (mark.type === 'textMark' ? [mark.text] : []))).toEqual([
    'Jan.',
    'Feb.',
    'März',
    'Apr.',
    'Mai',
    'Juni',
    'Juli',
    'Aug.',
    'Sept.',
    'Okt.',
    'Nov.',
    'Dez.',
    'Mo.',
    'Mi.',
    'Fr.',
  ]);
});
it('localizes calendar cell accessibility and tooltip values', () => {
  const layout = compileChart(
    {
      mark: 'calendar',
      locale: 'de-DE',
      data: [{ date: '2024-03-01', value: 1234.5 }],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        color: { field: 'value', type: 'quantitative', format: ',.1f' },
      },
    },
    options,
  );
  expect(
    layout.marks.filter((mark) => !mark.aria.decorative).map((mark) => mark.aria.label),
  ).toEqual(['1. März 2024, value: 1,2k']);
  expect(fields(layout)).toEqual([
    { title: 'März 2024', fields: [{ label: 'value', value: '1.234,5' }] },
  ]);
});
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

it('localizes the standalone endpoint fallback', () => {
  expect(formatEndpointValue(1234.5, undefined, 'de-DE')).toBe('1,2k');
});
it('predicts endpoint columns from localized values and dates', () => {
  const spec: ChartSpec = {
    ...temporal,
    data: ['A', 'B'].flatMap((series) => data.map((row) => ({ ...row, series }))),
    encoding: { ...temporal.encoding, color: { field: 'series', type: 'nominal' } },
    endpointLabels: { show: true, ends: 'both', placement: 'interior', format: ',.1f' },
  };
  const theme = resolveCompileTheme(spec.theme, options, spec.locale);
  const normalized = normalizeSpec(spec);
  const measureText = (text: string) => ({
    width: text === 'März 2024' ? 180 : text === '1.234,5' ? 140 : 20,
    height: 12,
  });
  expect(predictEndpointLabelsWidth(normalized, theme, measureText)).toBe(210);
});
it('keeps alt text numbers unchanged for a large dataset', () => {
  const spec = {
    ...temporal,
    data: Array.from({ length: 1234 }, (_, index) => ({ date: '2024-03-01', amount: index + 0.5 })),
  };
  expect(compileChart(spec, options).a11y.altText).toBe('Line chart (1234 data points)');
});

it('uses the supplied theme locale when axes receive independently built scales', () => {
  const spec = normalizeSpec(temporal);
  const area = { x: 50, y: 50, width: 500, height: 300 };
  const theme = resolveCompileTheme(undefined, options, 'de-DE');
  const axes = computeAxes(
    computeScales(spec, area, spec.data),
    area,
    {
      labelMode: 'all',
      legendPosition: 'right',
      annotationPosition: 'inline',
      axisLabelDensity: 'full',
      chromeMode: 'full',
      legendMaxHeight: -1,
    },
    theme,
  );
  expect({ x: axes.x?.ticks.map((t) => t.label), y: axes.y?.ticks.map((t) => t.label) }).toEqual({
    x: ['März', 'April'],
    y: ['1.234,5', '2.469,0'],
  });
});

it.each([
  'waffle',
  'parliament',
] as const)('localizes %s percentage accessibility labels', (type) => {
  const layout = compileChart(
    {
      mark: type === 'waffle' ? { type, units: 3, columns: 3 } : type,
      locale: 'de-DE',
      data: [
        { party: 'A', value: 1 },
        { party: 'B', value: 2 },
      ],
      encoding: {
        theta: { field: 'value', type: 'quantitative' },
        color: { field: 'party', type: 'nominal' },
      },
    },
    options,
  );
  expect(
    layout.marks.filter((mark) => !mark.aria.decorative).map((mark) => mark.aria.label),
  ).toEqual(
    type === 'waffle'
      ? ['A: 1 of 3 units (33,3\u00a0%)', 'B: 2 of 3 units (66,7\u00a0%)']
      : ['A: 1 seats (33,3\u00a0%)', 'B: 2 seats (66,7\u00a0%)'],
  );
});

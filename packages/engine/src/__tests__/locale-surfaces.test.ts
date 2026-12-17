import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer, compileTable } from '../compile';
import { resolveCompileTheme } from '../compile/theme-sources';
import { normalizeSpec } from '../compiler';
import { buildReaderSliceIndex } from '../design/reader-slices';
import { formatEndpointValue } from '../endpoint-labels/format';
import { predictEndpointLabelsWidth } from '../endpoint-labels/predict';
import { computeAxes } from '../layout/axes';
import { computeScales } from '../layout/scales';
import {
  data,
  fields,
  labels,
  options,
  rawData,
  rawName,
  rawX,
  table,
} from './locale-surfaces.test-support';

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
        data: ['A', 'B'].flatMap((series) =>
          data.map((row, index) => ({
            ...row,
            date: series === 'B' ? (index === 0 ? '2024-03-15' : '2024-04-15') : row.date,
            series,
          })),
        ),
        encoding: { ...temporal.encoding, color: { field: 'series', type: 'nominal' } },
        endpointLabels: { show: true, ends: 'both', format: ',.1f' },
      },
      options,
    );
    expect([
      layout.endpointLabels?.leading?.map(({ value, date }) => ({ value, date })),
      layout.endpointLabels?.entries.map(({ value, date }) => ({ value, date })),
    ]).toEqual([
      [
        { value: '1.234,5', date: 'März 2024' },
        { value: '1.234,5', date: '15. März 2024' },
      ],
      [
        { value: '2.469,0', date: 'Apr. 2024' },
        { value: '2.469,0', date: '15. Apr. 2024' },
      ],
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
    expect([...layout.tooltipDescriptors]).toEqual([
      [
        'rect-0',
        {
          title: 'A',
          fields: [
            {
              role: 'value',
              source: { field: 'amount', channel: 'y', panel: 'facet:One' },
              label: 'amount',
              value: '1.234,5',
              color: '#1390a0',
            },
          ],
        },
      ],
    ]);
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
  const warnings: string[] = [];
  const layout = compileChart(
    { ...temporal, locale: undefined },
    { ...options, theme: JSON.parse('{"locale":42}'), onWarn: (message) => warnings.push(message) },
  );
  expect({
    x: layout.axes.x?.ticks.map((t) => t.label),
    y: layout.axes.y?.ticks.map((t) => t.label),
    warnings,
  }).toEqual({
    x: ['March', 'April'],
    y: ['1,234.5', '2,469.0'],
    warnings: [
      '[INVALID_LOCALE_TYPE] locale must be a string such as "de-DE"; received 42. Using en-US.',
    ],
  });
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

it('reserves range margins using the drawn German value labels', () => {
  const layout = compileChart(
    {
      mark: 'range',
      locale: 'de-DE',
      data: rawData,
      labels: { density: 'all', content: 'value', format: ',.1f' },
      encoding: { x: rawX, x2: { field: 'upper', type: 'quantitative' }, y: rawName },
    },
    { ...options, measureText: (text) => ({ width: /,\d$/.test(text) ? 140 : 20, height: 12 }) },
  );
  expect(layout.area.x).toBe(158);
});

it('reserves outside bar margins using German label widths', () => {
  const layout = compileChart(
    {
      mark: 'bar',
      locale: 'de-DE',
      data: rawData,
      labels: { density: 'all', placement: 'outside', format: ',.1f' },
      encoding: { x: rawX, y: rawName },
    },
    { ...options, measureText: (text) => ({ width: /,\d$/.test(text) ? 140 : 20, height: 12 }) },
  );
  expect(layout.dimensions.width - layout.area.x - layout.area.width).toBe(169);
});

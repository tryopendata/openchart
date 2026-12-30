/** Values of one field print the same number of decimals within a chart (#263). */
import type { ChartSpec, TileMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { MINI_TOPO } from '../../geo/__tests__/compile-geo-map.test-support';
import { compileChart, compileGeoMap, compileTileMap } from '../../index';
import { resolveExactFormatter, resolveFieldFormatter } from '../field-format';
import { sharedFractionDigits } from '../value-precision';

describe('sharedFractionDigits', () => {
  it.each([
    [[1, 2], 0],
    [[12.5, 15], 1],
    [[1.25, 3, 4.5], 2],
    [[1.23456, 2], 2],
    [[0.1 + 0.2, 1], 1],
    [[-1.5, -2], 1],
    [['1.5', '2'], 1],
    [[null, Number.NaN, Number.POSITIVE_INFINITY, 2.5], 1],
    [[1234.56, 2], 0],
    [[0.001, 2, 3.5], 1],
    [[0, 0.5], 1],
    [[], undefined],
    [[null, 'n/a'], undefined],
    [[1234.5, 0.001], undefined],
  ])('%j shares %s', (values, digits) => {
    expect(sharedFractionDigits(values)).toBe(digits);
  });
});

describe('default value formatting', () => {
  it.each([
    [
      [1, 2],
      ['1', '2'],
    ],
    [
      [12.5, 15],
      ['12.5', '15.0'],
    ],
    [
      [1.25, 3, 4.5],
      ['1.25', '3.00', '4.50'],
    ],
    [
      [1234.5, 15, 2.5],
      ['1.2k', '15.0', '2.5'],
    ],
    [
      [0.001, 2, 3.5],
      ['0.001', '2.0', '3.5'],
    ],
    [
      [2023, 2024],
      ['2023', '2024'],
    ],
    [
      [-1.5, -2],
      ['−1.5', '−2.0'],
    ],
  ])('formats %j as %j', (values, labels) => {
    const format = resolveFieldFormatter({ values });
    expect(values.map(format)).toEqual(labels);
  });

  it('reads a one-shot iterable once and keeps its year context', () => {
    function* years() {
      yield 2023;
      yield 2024;
    }
    expect(resolveFieldFormatter({ values: years() })(2024)).toBe('2024');
  });

  it('uses the separators of the locale', () => {
    expect(resolveFieldFormatter({ values: [12.5, 15], locale: 'de-DE' })(15)).toBe('15,0');
  });

  it('leaves authored formats, tables and contexts alone', () => {
    expect(resolveFieldFormatter({ values: [12.5, 15], channelFormat: '.3f' })(15)).toBe('15.000');
    expect(resolveFieldFormatter({ values: [12.5, 15], surface: 'table' })(15)).toBe('15');
    expect(resolveFieldFormatter({ context: { extent: [12.5, 15] } })(15)).toBe('15');
  });
});

describe('exact formatting', () => {
  it('shares decimals, never abbreviates, and keeps a value that needs more', () => {
    const format = resolveExactFormatter([12.5, 15], undefined);
    expect([12.5, 15, 7.25, 12345.5].map(format)).toEqual(['12.5', '15.0', '7.25', '12,345.50']);
    expect(resolveExactFormatter([12.5, 15], '.0f')(12.5)).toBe('13');
  });
});

const bars = (rows: { name: string; value: number; group?: string }[]): ChartSpec => ({
  mark: 'bar',
  data: rows,
  encoding: {
    x: { field: 'value', type: 'quantitative' },
    y: { field: 'name', type: 'nominal' },
  },
  labels: { density: 'all' },
});

const barLabels = (marks: ReturnType<typeof compileChart>['marks']) =>
  marks.flatMap((mark) => (mark.type === 'rect' && mark.label ? [mark.label.text] : []));

describe('charts', () => {
  const rows = [
    { name: 'A', value: 12.5 },
    { name: 'B', value: 15 },
  ];

  it('agrees between bar labels and tooltips', () => {
    const layout = compileChart(bars(rows), { width: 680, height: 400 });
    expect(barLabels(layout.marks)).toEqual(['12.5', '15.0']);
    const values = [...layout.tooltipDescriptors.values()].map(
      (tip) => tip.fields.find((field) => field.role === 'x' || field.label === 'value')?.value,
    );
    expect(values).toEqual(['12.5', '15.0']);
  });

  it('keeps labels and tooltips on every row of the figure while a series is hidden', () => {
    const rows = [
      { name: 'A', group: 'p', value: 1 },
      { name: 'B', group: 'p', value: 2 },
      { name: 'A', group: 'q', value: 1.25 },
      { name: 'B', group: 'q', value: 3 },
    ];
    const spec = bars(rows);
    const layout = compileChart(
      {
        ...spec,
        encoding: { ...spec.encoding, color: { field: 'group', type: 'nominal' } },
        hiddenSeries: ['q'],
      },
      { width: 680, height: 400 },
    );
    const tips = [...layout.tooltipDescriptors.values()].map(
      (tip) => tip.fields.find((field) => field.label === 'value')?.value,
    );
    expect([barLabels(layout.marks), tips]).toEqual([
      ['1.00', '2.00'],
      ['1.00', '2.00'],
    ]);
  });

  it('shows both ends of a range and their change at the decimals they need', () => {
    const layout = compileChart(
      {
        mark: 'range',
        data: [
          { name: 'A', from: 1, to: 2.5 },
          { name: 'B', from: 2, to: 3.25 },
        ],
        encoding: {
          x: { field: 'from', type: 'quantitative' },
          x2: { field: 'to', type: 'quantitative' },
          y: { field: 'name', type: 'nominal' },
        },
      },
      { width: 680, height: 400 },
    );
    const tips = [...layout.tooltipDescriptors.values()].map((tip) =>
      tip.fields.map((field) => field.value).join(' '),
    );
    expect([...new Set(tips)]).toEqual(['1.00 2.50 +1.50', '2.00 3.25 +1.25']);
  });

  it('keeps the axis ticks it had', () => {
    const layout = compileChart(bars(rows), { width: 680, height: 400 });
    expect(layout.axes.x?.ticks.every((tick) => /^\d+$/.test(tick.label))).toBe(true);
  });

  it('shares precision across facet panels', () => {
    const base = bars([
      { name: 'A', value: 1, group: 'one' },
      { name: 'B', value: 2, group: 'one' },
      { name: 'A', value: 1.5, group: 'two' },
    ]);
    const layout = compileChart(
      {
        ...base,
        encoding: { ...base.encoding, facet: { field: 'group', type: 'nominal', columns: 2 } },
      },
      { width: 900, height: 400 },
    );
    expect(layout.facet?.panels.map((panel) => barLabels(panel.marks))).toEqual([
      ['1.0', '2.0'],
      ['1.5'],
    ]);
  });

  it('writes tile map alt text with the precision of its tiles', () => {
    const spec: TileMapSpec = {
      type: 'tilemap',
      data: [
        { state: 'CA', rate: 12.5 },
        { state: 'TX', rate: 15 },
      ],
      encoding: {
        state: { field: 'state', type: 'nominal' },
        value: { field: 'rate', type: 'quantitative' },
      },
    };
    const layout = compileTileMap(spec, { width: 680, height: 460 });
    const shown = layout.tiles.filter((tile) => tile.value != null).map((t) => t.formattedValue);
    expect(shown.sort()).toEqual(['12.5', '15.0']);
    expect(layout.a11y.altText).toContain('from 12.5 to 15.0');
  });
  it('shares the decimals of each field between the tooltips of a map', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', rate: 12.5 },
          { fips: '48', rate: 15 },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'rate', type: 'quantitative' },
        },
        points: {
          data: [
            { lat: 34, lon: -118, name: 'LA', pop: 3 },
            { lat: 31, lon: -100, name: 'TX', pop: 2.25 },
          ],
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          key: { field: 'name', type: 'nominal' },
          size: { field: 'pop', type: 'quantitative' },
        },
      },
      { width: 680, height: 460 },
    );
    const last = (key: string) => layout.tooltipDescriptors.get(key)?.fields.at(-1)?.value;
    expect(['06', '48', 'point:LA', 'point:TX'].map(last)).toEqual([
      '12.5',
      '15.0',
      '3.00',
      '2.25',
    ]);
  });
});

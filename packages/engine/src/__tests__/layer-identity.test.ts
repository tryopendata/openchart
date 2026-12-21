import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../compile';

const dimensions = { width: 640, height: 420 };

function pointLayer(name: string, value: number, format: string, zIndex: number): ChartSpec {
  return {
    mark: 'point',
    data: [{ id: 'same-key', name, x: 1, value }],
    zIndex,
    encoding: {
      key: { field: 'id', type: 'nominal' },
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'value', type: 'quantitative' },
      tooltip: [{ field: 'value', type: 'quantitative', title: name, format }],
    },
  };
}

describe('layered observation identity', () => {
  it.each([
    'shared',
    'independent',
  ] as const)('excludes missing observations from %s layer scale domains', (scale) => {
    const leaf = (missing: boolean): ChartSpec => ({
      mark: 'point',
      data: [
        { x: 10, y: 20 },
        { x: 20, y: 40 },
        ...(missing
          ? [
              { x: null, y: null },
              { x: '', y: '' },
            ]
          : []),
      ],
      encoding: {
        x: { field: 'x', type: 'quantitative', scale: { zero: false } },
        y: { field: 'y', type: 'quantitative', scale: { zero: false } },
      },
    });
    const compile = (missing: boolean) =>
      compileLayer(
        { layer: [leaf(missing), leaf(missing)], resolve: { scale: { y: scale } } },
        dimensions,
      );
    const before = compile(false);
    const after = compile(true);
    expect(after.marks).toHaveLength(before.marks.length);
    expect(after.marks.map((mark) => mark.type === 'point' && [mark.cx, mark.cy])).toEqual(
      before.marks.map((mark) => mark.type === 'point' && [mark.cx, mark.cy]),
    );
  });

  it.each([
    'shared',
    'independent',
  ] as const)('keeps each leaf tooltip and format attached to the painted mark with %s scales', (scale) => {
    const layout = compileLayer(
      {
        layer: [pointLayer('Revenue', 1250, '$,.0f', 1), pointLayer('Share', 0.25, '.0%', 0)],
        resolve: { scale: { y: scale } },
      },
      dimensions,
    );
    const rows = layout.marks.map((mark, index) => ({
      name: 'data' in mark && !Array.isArray(mark.data) ? mark.data.name : undefined,
      content: layout.tooltipDescriptors.get(`${mark.type}-${index}`),
    }));
    expect(rows).toEqual([
      {
        name: 'Share',
        content: expect.objectContaining({
          fields: [
            {
              label: 'Share',
              value: '25%',
              role: 'value',
              source: { field: 'value', channel: 'tooltip', tooltipIndex: 0, layer: 'layer:1' },
            },
          ],
        }),
      },
      {
        name: 'Revenue',
        content: expect.objectContaining({
          fields: [
            {
              label: 'Revenue',
              value: '$1,250',
              role: 'value',
              source: { field: 'value', channel: 'tooltip', tooltipIndex: 0, layer: 'layer:0' },
            },
          ],
        }),
      },
    ]);
    expect(layout.tooltipDescriptors.size).toBe(2);
  });

  it('keeps leaf keys distinct and stable across nested-layer paint order and viewport changes', () => {
    const first = pointLayer('First', 10, '.0f', 1);
    const second = pointLayer('Second', 20, '.0f', 0);
    const spec: LayerSpec = { layer: [{ layer: [first] }, second] };
    const before = compileLayer(spec, dimensions);
    const after = compileLayer(
      { ...spec, layer: [{ layer: [{ ...first, zIndex: -1 }] }, second] },
      { width: 320, height: 420 },
    );
    const keysByName = (layout: typeof before) =>
      new Map(
        layout.marks.map((mark) => [
          'data' in mark && !Array.isArray(mark.data) ? mark.data.name : undefined,
          mark.key,
        ]),
      );
    expect(new Set(before.marks.map((mark) => mark.key)).size).toBe(2);
    expect(keysByName(after)).toEqual(keysByName(before));
    expect(after.tooltipDescriptors.get('point-0')?.fields[0].label).toBe('First');
    expect(after.tooltipDescriptors.get('point-1')?.fields[0].label).toBe('Second');
    const single = compileLayer({ layer: [{ layer: [first] }] }, dimensions);
    expect(single.marks[0].key).toBe(keysByName(before).get('First'));
  });

  it.each([
    'line',
    'area',
  ] as const)('preserves distinct %s leaf identities and point formats when series names repeat', (mark) => {
    const leaf = (name: string, value: number, format: string): ChartSpec => ({
      mark,
      data: [
        { id: 'a', name, series: 'Shared', x: 1, value },
        { id: 'b', name, series: 'Shared', x: 2, value: value * 2 },
      ],
      encoding: {
        key: { field: 'id', type: 'nominal' },
        x: { field: 'x', type: 'ordinal' },
        y: { field: 'value', type: 'quantitative', stack: null },
        color: { field: 'series', type: 'nominal' },
        tooltip: [{ field: 'value', type: 'quantitative', title: name, format }],
      },
    });
    const layout = compileLayer(
      { layer: [leaf('Money', 10, '$.0f'), leaf('Rate', 0.1, '.0%')] },
      dimensions,
    );
    expect(new Set(layout.marks.map((item) => item.key)).size).toBe(layout.marks.length);
    const series = layout.marks.filter((item) => item.type === mark);
    expect(series).toHaveLength(2);
    expect(series.map((item) => item.seriesKey)).toEqual(['Shared', 'Shared']);
    expect(series.map((item) => item.dataPoints?.[0].tooltip?.fields)).toEqual([
      [
        {
          label: 'Money',
          value: '$10',
          role: 'value',
          source: { field: 'value', channel: 'tooltip', tooltipIndex: 0, layer: 'layer:0' },
        },
      ],
      [
        {
          label: 'Rate',
          value: '10%',
          role: 'value',
          source: { field: 'value', channel: 'tooltip', tooltipIndex: 0, layer: 'layer:1' },
        },
      ],
    ]);
    expect(series[0].pointKeys?.[0]).not.toBe(series[1].pointKeys?.[0]);
  });
});

describe('accessible observations in a layered figure', () => {
  const data = [
    { region: 'A', sales: 2 },
    { region: 'B', sales: 8 },
  ];
  const x = { field: 'region', type: 'ordinal' } as const;
  const y = { field: 'sales', type: 'quantitative' } as const;
  const encoding = { x, y };
  const point = { mark: 'point' } as const;

  it.each([
    'shared',
    'independent',
  ] as const)('describes the only painted leaf with %s y scales', (scale) => {
    const input = {
      data,
      encoding,
      chrome: { title: 'Sales by region' },
      resolve: { scale: { y: scale } },
      layer: [
        { ...point, transform: [{ filter: { field: 'sales', gt: 10 } }] },
        { layer: [{ ...point, transform: [{ filter: { field: 'sales', gt: 5 } }] }] },
      ],
    };
    for (const compile of [compileChart, compileLayer]) {
      const layout = compile(input, dimensions);
      expect(layout.marks.map((mark) => mark.type === 'point' && mark.data)).toEqual([data[1]]);
      expect(layout.a11y).toEqual({
        altText: 'Scatter plot showing Sales by region across 1 category (1 data point)',
        dataTableFallback: [
          ['region', 'sales'],
          ['B', 8],
        ],
        role: 'img',
        keyboardNavigable: true,
      });
    }
  });

  it('adds unseen points once without counting labels, repeated vertices or an average rule', () => {
    const layout = compileChart(
      {
        layer: [
          { mark: 'line', encoding, data },
          { ...point, encoding, data: [...data].reverse(), zIndex: -1 },
          { ...point, encoding, data: [data[1], { region: 'C', sales: 5 }] },
          { mark: 'text', data: [data[1]], encoding: { ...encoding, text: x } },
          { mark: 'rule', data: [{ average: 5 }], encoding: { y: { ...y, field: 'average' } } },
        ],
      },
      dimensions,
    );
    expect(layout.a11y).toEqual({
      altText: 'Line chart across 3 categories (3 data points)',
      dataTableFallback: [
        ['region', 'sales'],
        ['A', 2],
        ['B', 8],
        ['C', 5],
      ],
      role: 'img',
      keyboardNavigable: true,
    });
  });

  it('keeps both prepared measures under public headers and honors the dual-axis description', () => {
    const input = {
      data: [...data, data[0]].map((row) => ({ ...row, __count: 99 })),
      encoding: { x },
      locale: 'de-DE',
      a11y: { description: 'Regional sales and orders.', hidden: true },
      resolve: { scale: { y: 'independent' } },
      transform: [{ calculate: { field: 'sales', op: '*', value: 1.125 }, as: 'sales' }],
      layer: [
        { mark: 'bar', encoding: { y: { ...y, aggregate: 'sum' } } },
        { ...point, zIndex: -1, encoding: { y: { aggregate: 'count' } } },
      ],
    };
    const before = structuredClone(input);
    expect(compileChart(input, dimensions).a11y).toEqual({
      altText: 'Regional sales and orders.',
      dataTableFallback: [
        ['region', 'Sum of sales', 'Count'],
        ['A', '4,5', ''],
        ['B', '9', ''],
        ['A', '', '2'],
        ['B', '', '1'],
      ],
      role: 'img',
      keyboardNavigable: true,
      hidden: true,
    });
    expect(input).toEqual(before);
  });

  it('uses measure names for empty titles without exposing generated field aliases', () => {
    const layout = compileChart(
      {
        data: data.map((row) => ({ ...row, __count: 99, __sum_sales: 33 })),
        encoding: { x },
        layer: [
          { mark: 'bar', encoding: { y: { ...y, aggregate: 'sum', axis: { title: '' } } } },
          { ...point, encoding: { y: { aggregate: 'count', title: '' } } },
        ],
      },
      dimensions,
    );
    expect(layout.a11y).toEqual({
      altText:
        'Bar chart across 2 categories (2 data points). Scatter plot across 2 categories (2 data points)',
      dataTableFallback: [
        ['region', 'Sum of sales', 'Count'],
        ['A', 2, ''],
        ['B', 8, ''],
        ['A', '', 1],
        ['B', '', 1],
      ],
      role: 'img',
      keyboardNavigable: true,
    });
  });

  it('keeps distinct fields with the same authored title in separate columns', () => {
    const layout = compileChart(
      {
        data: [{ region: 'A', sales: 2, target: 8 }],
        encoding: { x },
        layer: [
          { mark: 'bar', encoding: { y: { ...y, title: 'Units' } } },
          { ...point, encoding: { y: { ...y, field: 'target', title: 'Units' } } },
        ],
      },
      dimensions,
    );
    expect(layout.a11y).toEqual({
      altText:
        'Bar chart across 1 category (1 data point). Scatter plot across 1 category (1 data point)',
      dataTableFallback: [
        ['region', 'Units', 'Units'],
        ['A', 2, ''],
        ['A', '', 8],
      ],
      role: 'img',
      keyboardNavigable: true,
    });
  });

  it('preserves repeated source rows and caps the combined table after matching overlays', () => {
    const rows = Array.from({ length: 1001 }, (_, sales) => ({ region: 'A', sales }));
    const layout = compileChart(
      {
        encoding,
        layer: [
          { ...point, data: [rows[0], ...rows.slice(0, 2)] },
          { ...point, data: rows },
        ],
      },
      dimensions,
    );
    expect(layout.a11y).toEqual({
      altText: 'Scatter plot across 1 category (1002 data points)',
      dataTableFallback: [
        ['region', 'sales'],
        ['A', 0],
        ...rows.slice(0, 999).map((row) => ['A', row.sales]),
      ],
      totalRows: 1002,
      role: 'img',
      keyboardNavigable: true,
    });
  });
});

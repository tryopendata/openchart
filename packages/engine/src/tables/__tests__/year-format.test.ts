import type { ColumnConfig, TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { renderStaticSVG } from '../../../../vanilla/src/static';
import { compileTable } from '../../compile';

const options = { width: 800, height: 600 };
const years = [2015, 2016, 2024];
const yearSpec: TableSpec = {
  type: 'table',
  locale: 'en-US',
  data: years.map((year) => ({ year })),
  columns: [{ key: 'year', label: 'Year' }],
};

function formattedRows(spec: TableSpec) {
  return compileTable(spec, options).rows.map((row) =>
    row.cells.map(({ cellType, formattedValue }) => [cellType, formattedValue]),
  );
}

describe('table year formatting', () => {
  it('formats integer years by key or label in text, heatmap and bar cells', () => {
    const spec: TableSpec = {
      ...yearSpec,
      data: years.map((year) => ({ startYear: year, end: year, fiscalYear: year })),
      columns: [
        { key: 'startYear', label: 'Start' },
        { key: 'end', label: 'End year', heatmap: {} },
        { key: 'fiscalYear', label: 'Fiscal period', bar: {} },
      ],
      sort: { column: 'startYear', direction: 'asc' },
    };
    expect(formattedRows(spec)).toEqual([
      [
        ['text', '2015'],
        ['heatmap', '2015'],
        ['bar', '2015'],
      ],
      [
        ['text', '2016'],
        ['heatmap', '2016'],
        ['bar', '2016'],
      ],
      [
        ['text', '2024'],
        ['heatmap', '2024'],
        ['bar', '2024'],
      ],
    ]);
  });

  it('uses the ungrouped year in search', () => {
    const spec = { ...yearSpec, search: true };
    const search = (query: string) =>
      compileTable(spec, { ...options, search: query }).rows.map((row) => row.data);

    expect(search('2015')).toEqual([{ year: 2015 }]);
    expect(search('2,015')).toEqual([]);
  });

  it('leaves numeric strings intact without letting them change the year format', () => {
    const spec = { ...yearSpec, data: [...yearSpec.data, { year: '100000' }] };
    expect(formattedRows(spec)).toEqual([
      [['text', '2015']],
      [['text', '2016']],
      [['text', '2024']],
      [['text', '100000']],
    ]);
  });

  it('groups sums even when their quantitative column formats years', () => {
    const layout = compileTable(
      {
        ...yearSpec,
        columns: [{ key: 'year', label: 'Year', type: 'quantitative' }],
        totalRow: true,
      },
      options,
    );

    expect(layout.totalRow?.cells.map((cell) => cell.formattedValue)).toEqual(['6,055']);
    expect(layout.rows.map((row) => row.cells[0].formattedValue)).toEqual(['2015', '2016', '2024']);
  });

  const fallbackCases: {
    name: string;
    column: ColumnConfig;
    values: unknown[];
    expected: string[];
  }[] = [
    { name: 'all-null year columns', column: { key: 'year' }, values: [null], expected: [''] },
    {
      name: 'years outside the supported range',
      column: { key: 'year' },
      values: [2015, 120000],
      expected: ['2,015', '120,000'],
    },
    {
      name: 'non-integer years',
      column: { key: 'year' },
      values: [2015, 2015.5],
      expected: ['2,015', '2,015.50'],
    },
    {
      name: 'explicit formats',
      column: { key: 'year', format: ',.1f' },
      values: [2015],
      expected: ['2,015.0'],
    },
    {
      name: 'non-year fields',
      column: { key: 'population' },
      values: [2015, 2024],
      expected: ['2,015', '2,024'],
    },
  ];

  it.each(fallbackCases)('keeps existing formatting for $name', ({ column, values, expected }) => {
    const layout = compileTable(
      {
        ...yearSpec,
        columns: [column],
        data: values.map((value) => ({ [column.key]: value })),
      },
      options,
    );
    expect(layout.rows.map((row) => row.cells[0].formattedValue)).toEqual(expected);
  });

  it('renders ungrouped year labels in standalone SVG', () => {
    const svg = renderStaticSVG(yearSpec, { width: 640, watermark: false });
    expect(Array.from(svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g), ([, text]) => text)).toEqual([
      'YEAR',
      '2015',
      '2016',
      '2024',
    ]);
  });
});

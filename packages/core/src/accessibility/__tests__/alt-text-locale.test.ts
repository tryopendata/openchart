import { describe, expect, it } from 'vitest';
import type { Mark } from '../../types/layout';
import type { ChartSpec } from '../../types/spec';
import { generateAltText, generateDataTable } from '../alt-text';
import { generateAriaLabels } from '../aria';

const data = [
  { date: new Date('2024-03-01'), value: 1234.5 },
  { date: new Date('2025-04-02'), value: 2345.6 },
];
const spec: ChartSpec = {
  mark: 'line',
  data,
  encoding: { x: { field: 'date', type: 'temporal' }, y: { field: 'value', type: 'quantitative' } },
};

describe('localized accessibility', () => {
  it('omits a same-year date range in every locale', () => {
    const rows = [{ date: '2024-03-01' }, { date: '2024-04-02' }];
    expect(generateAltText(spec, rows, 'de-DE')).toBe('Line chart (2 data points)');
  });
  it('keeps large alt-text counts ungrouped', () => {
    const rows = Array.from({ length: 1500 }, () => ({ value: 1 }));
    expect(generateAltText(spec, rows, 'de-DE')).toBe('Line chart (1500 data points)');
  });
  it('keeps category counts ungrouped and the words English', () => {
    const bars: ChartSpec = {
      mark: 'bar',
      data: [],
      encoding: { x: { field: 'c', type: 'nominal' }, y: { field: 'v', type: 'quantitative' } },
    };
    const many = Array.from({ length: 1500 }, (_, i) => ({ c: `c${i}` }));
    expect(generateAltText(bars, [{ c: 'A' }], 'de-DE')).toBe(
      'Bar chart across 1 category (1 data point)',
    );
    expect(generateAltText(bars, many, 'de-DE')).toBe(
      'Bar chart across 1500 categories (1500 data points)',
    );
  });
  it('formats numeric years as years with one granularity for the column', () => {
    expect(generateDataTable(spec, [{ date: 2020 }, { date: 2021 }], 'de-DE')).toEqual([
      ['date', 'value'],
      ['2020', ''],
      ['2021', ''],
    ]);
  });
  it('keeps hours for every row of an hourly column', () => {
    expect(
      generateDataTable(
        spec,
        [{ date: '2024-03-01T00:00:00Z' }, { date: '2024-03-01T13:00:00Z' }],
        'de-DE',
      ),
    ).toEqual([
      ['date', 'value'],
      ['1. März 00:00', ''],
      ['1. März 13:00', ''],
    ]);
  });
  it('preserves all numeric digits without grouping', () => {
    expect(
      generateDataTable(
        spec,
        [{ value: 1.23456 }, { value: -1234.56789 }, { value: 1.23456e-7 }],
        'de-DE',
      ),
    ).toEqual([
      ['date', 'value'],
      ['', '1,23456'],
      ['', '−1234,56789'],
      ['', '1,23456e-7'],
    ]);
  });
  it('keeps large line point counts ungrouped', () => {
    const marks: Mark[] = [
      {
        type: 'line',
        points: Array.from({ length: 1234 }, () => ({ x: 0, y: 0 })),
        stroke: '#000',
        strokeWidth: 1,
        data: [],
        aria: { label: '' },
      },
    ];
    expect([...generateAriaLabels(marks, 'de-DE')]).toEqual([
      ['mark-0', 'Line series: Series with 1234 points'],
    ]);
  });
  it('preserves exact default output for explicit en-US', () => {
    const marks: Mark[] = [
      {
        type: 'rect',
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        fill: '#000',
        data: data[0],
        aria: { label: '' },
      },
    ];
    expect(generateAltText(spec, data, 'en-US')).toBe(generateAltText(spec, data));
    expect(generateDataTable(spec, data, 'en-US')).toEqual(generateDataTable(spec, data));
    expect([...generateAriaLabels(marks, 'en-US')]).toEqual([...generateAriaLabels(marks)]);
  });

  it('parses encoded temporal values like the engine', () => {
    const rows = [
      { date: '2024-03-01', value: null },
      { date: Date.UTC(2024, 2, 1), value: 0 },
    ];
    expect(generateDataTable(spec, rows, 'de-DE')).toEqual([
      ['date', 'value'],
      ['März 2024', ''],
      [String(Date.UTC(2024, 2, 1)), '0'],
    ]);
  });

  it('keeps English prose and formats the temporal range in German', () => {
    expect(generateAltText(spec, data, 'de-DE')).toBe(
      'Line chart from 2024 to 2025 (2 data points)',
    );
    expect(generateAltText(spec, data)).toBe('Line chart from 2024 to 2025 (2 data points)');
  });
  it('formats table dates and numbers while preserving raw default output', () => {
    expect(generateDataTable(spec, data, 'de-DE')).toEqual([
      ['date', 'value'],
      ['1. März 2024', '1234,5'],
      ['2. Apr. 2025', '2345,6'],
    ]);
    expect(generateDataTable(spec, data)).toEqual([
      ['date', 'value'],
      [data[0].date, 1234.5],
      [data[1].date, 2345.6],
    ]);
  });
  it('formats mark values without translating label words', () => {
    const marks: Mark[] = [
      {
        type: 'rect',
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        fill: '#000',
        data: data[0],
        aria: { label: '' },
      },
    ];
    expect([...generateAriaLabels(marks, 'de-DE')]).toEqual([
      ['mark-0', 'Data point: date: 1. März 2024, value: 1,2k'],
    ]);
    expect([...generateAriaLabels(marks)]).toEqual([
      ['mark-0', 'Data point: date: 2024-03-01, value: 1.2k'],
    ]);
  });
});

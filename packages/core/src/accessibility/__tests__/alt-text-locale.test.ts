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
  it('formats encoded ISO strings and numeric timestamps as dates', () => {
    const rows = [
      { date: '2024-03-01', value: null },
      { date: Date.UTC(2024, 2, 1), value: 0 },
    ];
    expect(generateDataTable(spec, rows, 'de-DE')).toEqual([
      ['date', 'value'],
      ['1. März 2024', ''],
      ['1. März 2024', '0'],
    ]);
  });

  it('keeps English prose and formats the temporal range in German', () => {
    expect(generateAltText(spec, data, 'de-DE')).toBe(
      'Line chart from 1. März 2024 to 2. Apr. 2025 (2 data points)',
    );
    expect(generateAltText(spec, data)).toBe('Line chart from 2024 to 2025 (2 data points)');
  });
  it('formats table dates and numbers while preserving raw default output', () => {
    expect(generateDataTable(spec, data, 'de-DE')).toEqual([
      ['date', 'value'],
      ['1. März 2024', '1.234,50'],
      ['2. Apr. 2025', '2.345,60'],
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

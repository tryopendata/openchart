import type { ColumnConfig } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { formatCell, formatValueForSearch } from '../format-cells';

describe('formatCell', () => {
  it('formats null as empty string', () => {
    const col: ColumnConfig = { key: 'x' };
    const result = formatCell(null, col);
    expect(result.formattedValue).toBe('');
    expect(result.value).toBeNull();
  });

  it('formats undefined as empty string', () => {
    const col: ColumnConfig = { key: 'x' };
    const result = formatCell(undefined, col);
    expect(result.formattedValue).toBe('');
    expect(result.value).toBeUndefined();
  });

  it('applies d3-format string to numbers', () => {
    const col: ColumnConfig = { key: 'x', format: ',.0f' };
    const result = formatCell(1234567, col);
    expect(result.formattedValue).toBe('1,234,567');
  });

  it('applies d3-format with dollar sign', () => {
    const col: ColumnConfig = { key: 'x', format: '$,.2f' };
    const result = formatCell(1234.5, col);
    expect(result.formattedValue).toBe('$1,234.50');
  });

  it('applies d3-format with percentage', () => {
    const col: ColumnConfig = { key: 'x', format: '.1%' };
    const result = formatCell(0.456, col);
    expect(result.formattedValue).toBe('45.6%');
  });

  it('auto-formats numbers without explicit format', () => {
    const col: ColumnConfig = { key: 'x' };
    const result = formatCell(42, col);
    expect(result.formattedValue).toBe('42');
  });

  it('formats Date values', () => {
    const col: ColumnConfig = { key: 'x' };
    const date = new Date('2023-06-15');
    const result = formatCell(date, col);
    // formatDate reads UTC fields by default, so this is timezone-stable
    expect(result.formattedValue).toBe('Jun 15, 2023');
  });

  it('handles NaN gracefully (not numeric, falls through to String)', () => {
    const col: ColumnConfig = { key: 'x' };
    const result = formatCell(NaN, col);
    // NaN is not isFinite, so falls through to String(NaN)
    expect(result.formattedValue).toBe('NaN');
  });

  it('handles Infinity gracefully (not numeric, falls through to String)', () => {
    const col: ColumnConfig = { key: 'x' };
    const result = formatCell(Infinity, col);
    expect(result.formattedValue).toBe('Infinity');
  });

  it('handles -Infinity gracefully', () => {
    const col: ColumnConfig = { key: 'x' };
    const result = formatCell(-Infinity, col);
    expect(result.formattedValue).toBe('-Infinity');
  });

  it('does not crash on invalid d3-format string', () => {
    const col: ColumnConfig = { key: 'x', format: '%%%invalid%%%' };
    // Should not throw, falls through to auto-format
    const result = formatCell(42, col);
    expect(result.formattedValue).toBe('42');
  });

  it('formats plain strings as-is', () => {
    const col: ColumnConfig = { key: 'x' };
    const result = formatCell('hello world', col);
    expect(result.formattedValue).toBe('hello world');
  });

  it('formats booleans as strings', () => {
    const col: ColumnConfig = { key: 'x' };
    const result = formatCell(true, col);
    expect(result.formattedValue).toBe('true');
  });

  it('preserves raw value in output', () => {
    const col: ColumnConfig = { key: 'x' };
    const result = formatCell(42, col);
    expect(result.value).toBe(42);
  });

  it('returns empty style object', () => {
    const col: ColumnConfig = { key: 'x' };
    const result = formatCell('test', col);
    expect(result.style).toEqual({});
  });

  it('d3-format string ignored for non-numeric values', () => {
    const col: ColumnConfig = { key: 'x', format: ',.0f' };
    const result = formatCell('not a number', col);
    expect(result.formattedValue).toBe('not a number');
  });

  it('supports literal suffix format .0f%', () => {
    const col: ColumnConfig = { key: 'x', format: '.0f%' };
    const result = formatCell(32.5, col);
    expect(result.formattedValue).toBe('33%');
  });

  it('supports literal suffix format $,.2~fT', () => {
    const col: ColumnConfig = { key: 'x', format: '$,.2~fT' };
    const result = formatCell(3.75, col);
    expect(result.formattedValue).toBe('$3.75T');
  });
});

describe('formatValueForSearch', () => {
  it('returns empty string for null', () => {
    const col: ColumnConfig = { key: 'x' };
    expect(formatValueForSearch(null, col)).toBe('');
  });

  it('formats numbers with d3-format for search', () => {
    const col: ColumnConfig = { key: 'x', format: ',.0f' };
    expect(formatValueForSearch(1234, col)).toBe('1,234');
  });

  it('falls back to String for non-numeric values', () => {
    const col: ColumnConfig = { key: 'x' };
    expect(formatValueForSearch('hello', col)).toBe('hello');
  });

  it('supports literal suffix format in search', () => {
    const col: ColumnConfig = { key: 'x', format: '.0f%' };
    expect(formatValueForSearch(32.5, col)).toBe('33%');
  });
});

describe('date formats on temporal columns', () => {
  const monthYear: ColumnConfig = { key: 'd', type: 'temporal', format: '%b %Y' };
  const longDate: ColumnConfig = { key: 'd', type: 'temporal', format: '%b %-d, %Y' };

  it.each([
    ['a Date', new Date('2024-03-15T00:00:00Z')],
    ['a date-only string', '2024-03-15'],
    ['a date-time string', '2024-03-15T10:00:00Z'],
  ])('formats %s with the column format', (_label, value) => {
    expect(formatCell(value, monthYear).formattedValue).toBe('Mar 2024');
  });

  it('formats a date-only string as its UTC calendar day', () => {
    expect(formatCell('2024-03-15', longDate).formattedValue).toBe('Mar 15, 2024');
  });

  it('keeps the raw value alongside the formatted text', () => {
    expect(formatCell('2024-03-15', monthYear).value).toBe('2024-03-15');
  });

  it('keeps today\'s output for ISO strings with a "%" format and no explicit type', () => {
    const untyped: ColumnConfig = { key: 'd', format: '%b %Y' };
    expect(formatCell('2024-03-15', untyped).formattedValue).toBe('2024-03-15');
  });

  it('prints an unparseable date string as typed', () => {
    expect(formatCell('next spring', monthYear).formattedValue).toBe('next spring');
  });

  it.each([
    '2024-13-45',
    '2024-02-30',
    '2024-03-15T25:00:00',
  ])('prints the calendar-impossible date %s as typed', (impossible) => {
    expect(formatCell(impossible, monthYear).formattedValue).toBe(impossible);
  });

  it('formats a date-time with no offset as UTC, so a late evening stays on its day', () => {
    expect(formatCell('2024-03-15T22:00:00', longDate).formattedValue).toBe('Mar 15, 2024');
  });

  it('falls back to automatic formatting when the format has no "%" directive', () => {
    const noDirective: ColumnConfig = { key: 'd', type: 'temporal', format: ',.0f' };
    expect(formatCell(new Date('2023-06-15'), noDirective).formattedValue).toBe('Jun 15, 2023');
    expect(formatCell('2024-03-15', noDirective).formattedValue).toBe('2024-03-15');
  });

  it('leaves a temporal column without a format on the automatic path', () => {
    const noFormat: ColumnConfig = { key: 'd', type: 'temporal' };
    expect(formatCell(new Date('2023-06-15'), noFormat).formattedValue).toBe('Jun 15, 2023');
  });

  it('leaves number formats unchanged', () => {
    const numeric: ColumnConfig = { key: 'x', type: 'quantitative', format: ',.0f' };
    expect(formatCell(1234567, numeric).formattedValue).toBe('1,234,567');
  });

  it('searches the formatted text', () => {
    expect(formatValueForSearch('2024-03-15', monthYear)).toBe('Mar 2024');
    expect(formatValueForSearch(new Date('2024-03-15T00:00:00Z'), longDate)).toBe('Mar 15, 2024');
  });

  it('searches an untyped ISO string as typed', () => {
    const untyped: ColumnConfig = { key: 'd', format: '%b %Y' };
    expect(formatValueForSearch('2024-03-15', untyped)).toBe('2024-03-15');
  });
});

import type { RectMark } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { filterHighlighted } from '../highlight-filter';

const marks: RectMark[] = ['A', 'B', 'C'].map((category) => ({
  type: 'rect',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  fill: 'red',
  data: { category },
  aria: { label: category },
}));

describe('highlight label candidates', () => {
  it.each([undefined, []])('passes through without highlight (%j)', (highlight) => {
    expect(filterHighlighted(marks, highlight, 'category')).toBe(marks);
  });
  it('reads the category from mark data', () => {
    expect(filterHighlighted(marks, ['B'], 'category')).toEqual([marks[1]]);
  });
  it('prefers seriesKey over the category field', () => {
    const series = marks.map((m) => ({ ...m, seriesKey: 'Focus' }));
    expect(filterHighlighted(series, ['Focus'], 'category')).toEqual(series);
    expect(filterHighlighted(series, ['B'], 'category')).toEqual([]);
  });
  it('does not label unknown highlights or absent color fields', () => {
    expect(filterHighlighted(marks, ['Unknown'], 'category')).toEqual([]);
    expect(filterHighlighted(marks, ['B'], undefined)).toEqual([]);
  });
  it('compares numeric data as strings', () => {
    expect(
      filterHighlighted([{ ...marks[0], data: { category: 2 } }], ['2'], 'category'),
    ).toHaveLength(1);
  });
});

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, validateSpec } from '../../index';

function spec(mark: 'bar' | 'line' | 'point', value: string | number): ChartSpec {
  return {
    mark,
    data: [
      { x: 1, y: 2 },
      { x: 2, y: 3 },
    ],
    encoding: {
      x: {
        field: 'x',
        type: mark === 'line' ? 'ordinal' : mark === 'bar' ? 'nominal' : 'quantitative',
      },
      y: { field: 'y', type: 'quantitative' },
      color: { value },
    },
  };
}

describe('constant color encoding', () => {
  it.each([
    'bar',
    'line',
    'point',
  ] as const)('validates and draws a %s in the constant color', (mark) => {
    const input = spec(mark, '#ff0000');
    expect(validateSpec(input).errors).toEqual([]);
    const layout = compileChart(input, { width: 600, height: 400 });
    expect(layout.marks.length).toBeGreaterThan(0);
    for (const item of layout.marks.filter(
      (item) => item.type === (mark === 'bar' ? 'rect' : mark),
    )) {
      expect(mark === 'line' && 'stroke' in item ? item.stroke : 'fill' in item && item.fill).toBe(
        '#ff0000',
      );
    }
  });

  it('rejects a numeric constant at its value path', () => {
    expect(validateSpec(spec('bar', 5)).errors).toEqual([
      expect.objectContaining({
        code: 'INVALID_VALUE',
        path: '/encoding/color/value',
        message: 'encoding.color.value must be a color string.',
      }),
    ]);
  });

  it('keeps the missing-field error for an empty color definition', () => {
    const input = spec('bar', '#ff0000');
    expect(validateSpec({ ...input, encoding: { ...input.encoding, color: {} } }).errors).toEqual([
      expect.objectContaining({ code: 'MISSING_FIELD', path: '/encoding/color/field' }),
    ]);
  });
});

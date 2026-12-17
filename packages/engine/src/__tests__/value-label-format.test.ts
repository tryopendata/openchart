import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../compile';

const options = { width: 680, height: 360, onWarn: () => {} };

describe('normalized label format precedence', () => {
  for (const horizontal of [true, false]) {
    it(`honors value-channel format for ${horizontal ? 'horizontal' : 'vertical'} bars`, () => {
      const value = {
        field: 'value',
        type: 'quantitative' as const,
        stack: 'normalize' as const,
        format: '.2%',
      };
      const category = { field: 'category', type: 'nominal' as const };
      const spec: ChartSpec = {
        data: [
          { category: 'A', series: 'one', value: 1 },
          { category: 'A', series: 'two', value: 2 },
        ],
        mark: 'bar',
        encoding: {
          ...(horizontal ? { x: value, y: category } : { x: category, y: value }),
          color: { field: 'series', type: 'nominal' },
        },
        labels: { density: 'all' },
      };
      const texts = (spec: ChartSpec) =>
        compileChart(spec, options)
          .marks.filter((mark) => mark.type === 'rect')
          .map((mark) => mark.label?.text);
      expect(texts(spec)).toEqual(['33.33%', '66.67%']);
      expect(texts({ ...spec, labels: { density: 'all', format: '.1%' } })).toEqual([
        '33.3%',
        '66.7%',
      ]);
      const unformatted = { ...value, format: undefined };
      expect(
        texts({
          ...spec,
          encoding: { ...spec.encoding, ...(horizontal ? { x: unformatted } : { y: unformatted }) },
        }),
      ).toEqual(['33%', '67%']);
    });
  }
});

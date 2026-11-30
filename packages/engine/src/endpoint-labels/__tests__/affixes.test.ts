import type { ChartSpec } from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { normalizeSpec } from '../../compiler/normalize';
import { predictEndpointLabelsWidth } from '../predict';

const spec: ChartSpec = {
  mark: 'line',
  data: ['A', 'B'].flatMap((series) => [
    { series, year: '2023', value: 120 },
    { series, year: '2024', value: 638 },
  ]),
  encoding: {
    x: { field: 'year', type: 'ordinal' },
    y: { field: 'value', type: 'quantitative', axis: { format: ',.0f', labelSuffix: 'axis' } },
    color: { field: 'series', type: 'nominal' },
  },
  endpointLabels: { prefix: '$', suffix: 'bn' },
};

describe('endpoint value affixes', () => {
  it('wraps each displayed value with the explicit endpoint units', () => {
    const layout = compileChart(spec, { width: 680, height: 400 });
    expect(layout.endpointLabels?.entries.map((entry) => entry.value)).toEqual([
      '$638bn',
      '$638bn',
    ]);
  });

  it.each([12, 14])('reserves the drawn column width at axisTick %s', (axisTick) => {
    for (const width of [360, 680]) {
      const input: ChartSpec = { ...spec, theme: { fonts: { sizes: { axisTick } } } };
      const normalized = normalizeSpec(input);
      if ('type' in normalized) throw new Error('Expected a chart spec');
      const layout = compileChart(input, { width, height: 446 });
      const column = layout.endpointLabels;
      expect(column?.entries).toHaveLength(2);
      expect(column?.bounds.width).toBeCloseTo(
        predictEndpointLabelsWidth(normalized, resolveTheme(input.theme)),
      );
      const plain = compileChart(
        { ...input, endpointLabels: { show: true } },
        { width, height: 446 },
      );
      expect(column!.bounds.width).toBeGreaterThan(plain.endpointLabels!.bounds.width);
    }
  });

  it('adds no affixes when only the series name is displayed', () => {
    const layout = compileChart(
      { ...spec, endpointLabels: { prefix: '$', suffix: 'bn', content: 'label' } },
      { width: 680, height: 400 },
    );
    expect(layout.endpointLabels?.entries.map((entry) => [entry.labelLines, entry.value])).toEqual([
      [['A'], ''],
      [['B'], ''],
    ]);
  });

  it('formats the value at both ends', () => {
    const layout = compileChart(
      { ...spec, endpointLabels: { prefix: '$', suffix: 'bn', ends: 'both', content: 'value' } },
      { width: 680, height: 400 },
    );
    expect(layout.endpointLabels?.entries.map((entry) => entry.labelLines)).toEqual([
      ['$638bn'],
      ['$638bn'],
    ]);
    expect(layout.endpointLabels?.leading?.map((entry) => entry.labelLines)).toEqual([
      ['$120bn'],
      ['$120bn'],
    ]);
  });

  it('does not inherit the y axis affixes', () => {
    const layout = compileChart({ ...spec, endpointLabels: true }, { width: 680, height: 400 });
    expect(layout.endpointLabels?.entries.map((entry) => entry.value)).toEqual(['638', '638']);
  });
});

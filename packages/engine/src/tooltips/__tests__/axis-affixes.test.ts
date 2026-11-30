import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';

const spec: ChartSpec = {
  mark: 'line',
  data: [
    { date: '2024-01-01', value: 638 },
    { date: '2025-01-01', value: 640 },
  ],
  encoding: {
    x: { field: 'date', type: 'temporal' },
    y: { field: 'value', type: 'quantitative', axis: { format: ',.0f' } },
  },
};

function tooltip(input: ChartSpec) {
  const layout = compileChart(input, { width: 680, height: 400 });
  const line = layout.marks.find((mark) => mark.type === 'line');
  const content =
    line?.type === 'line'
      ? line.dataPoints?.[0].tooltip
      : layout.tooltipDescriptors.values().next().value;
  if (!content) throw new Error('Expected a point tooltip');
  return content;
}

describe('axis affixes in automatic tooltip rows', () => {
  it('wraps the y value with its axis units and preserves the temporal title', () => {
    const baseline = tooltip(spec);
    const result = tooltip({
      ...spec,
      encoding: {
        ...spec.encoding,
        x: { ...spec.encoding.x!, axis: { labelPrefix: 'before', labelSuffix: 'after' } },
        y: {
          ...spec.encoding.y!,
          axis: { format: ',.0f', labelPrefix: '$', labelSuffix: 'bn' },
        },
      },
    });
    expect(result).toEqual({
      ...baseline,
      fields: baseline.fields.map((field) => ({ ...field, value: '$638bn' })),
    });
  });

  it('adds units to a quantitative x row independently of the y row', () => {
    const input: ChartSpec = {
      ...spec,
      mark: 'point',
      data: [{ x: 25, value: 638 }],
      encoding: {
        x: { field: 'x', type: 'quantitative', axis: { format: '.0f' } },
        y: spec.encoding.y,
      },
    };
    const baseline = tooltip(input);
    const result = tooltip({
      ...input,
      encoding: {
        ...input.encoding,
        x: { ...input.encoding.x!, axis: { format: '.0f', labelSuffix: '%' } },
      },
    });
    expect(result).toEqual({
      ...baseline,
      fields: baseline.fields.map((field) =>
        field.source?.channel === 'x' ? { ...field, value: '25%' } : field,
      ),
    });
  });

  it('keeps explicit tooltip channels free of positional axis affixes', () => {
    const result = tooltip({
      ...spec,
      encoding: {
        ...spec.encoding,
        y: { ...spec.encoding.y!, axis: { labelPrefix: '$', labelSuffix: 'bn' } },
        tooltip: { field: 'value', type: 'quantitative', format: ',.0f' },
      },
    });
    expect(result.fields).toEqual([
      {
        label: 'value',
        value: '638',
        role: 'value',
        source: { field: 'value', channel: 'tooltip', tooltipIndex: 0 },
      },
    ]);
  });

  it('leaves arc tooltip rows unchanged', () => {
    const arc: ChartSpec = {
      mark: 'arc',
      data: [{ name: 'A', value: 638 }],
      encoding: {
        theta: { field: 'value', type: 'quantitative' },
        color: { field: 'name', type: 'nominal' },
      },
    };
    const baseline = compileChart(arc, { width: 680, height: 400 });
    const result = compileChart(
      {
        ...arc,
        encoding: {
          ...arc.encoding,
          theta: { ...arc.encoding.theta!, axis: { labelPrefix: '$', labelSuffix: 'bn' } },
        },
      },
      { width: 680, height: 400 },
    );
    expect(result.tooltipDescriptors).toEqual(baseline.tooltipDescriptors);
    expect(result.tooltipDescriptors.size).toBe(1);
  });

  it('leaves every row unchanged with empty affixes or axis false', () => {
    expect(
      tooltip({
        ...spec,
        encoding: {
          ...spec.encoding,
          y: { ...spec.encoding.y!, axis: { format: ',.0f', labelPrefix: '', labelSuffix: '' } },
        },
      }),
    ).toEqual(tooltip(spec));
    expect(
      tooltip({
        ...spec,
        encoding: { ...spec.encoding, y: { ...spec.encoding.y!, axis: false } },
      }).fields[0].value,
    ).toBe('638');
  });
});

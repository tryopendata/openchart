import { describe, expect, it } from 'vitest';
import { compileChart } from '../compile';

const OPTIONS = { width: 600, height: 400 };

describe('channel-level legend on color', () => {
  const base = {
    mark: 'line',
    data: [
      { date: '2020-01-01', value: 1, group: 'A' },
      { date: '2021-01-01', value: 2, group: 'A' },
    ],
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
    },
  };

  it('legend: null leaves the figure policy unchanged', () => {
    const result = compileChart(
      {
        ...base,
        encoding: {
          ...base.encoding,
          color: { field: 'group', type: 'nominal', legend: null },
        },
      },
      OPTIONS,
    );
    expect(result.legends).toEqual([]);
  });

  it('reports conflicting positions at the channel rather than dropping one', () => {
    expect(() =>
      compileChart(
        {
          ...base,
          legend: { position: 'bottom' },
          encoding: {
            ...base.encoding,
            color: { field: 'group', type: 'nominal', legend: { position: 'top' } },
          },
        },
        OPTIONS,
      ),
    ).toThrow('/encoding/color/legend/position');
  });
});

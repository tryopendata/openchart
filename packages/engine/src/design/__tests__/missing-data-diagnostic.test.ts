/** The missing-data diagnostic counts rows in readable English (#266). */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, diagnoseChart } from '../../index';

const REST = 'Missing values are not zero; explain omissions or gaps in the methodology.';

describe('missing data diagnostic', () => {
  it.each([
    [1, `1 observation has no price. ${REST}`],
    [2, `2 observations have no price. ${REST}`],
  ])('describes %i missing rows', (missing, message) => {
    const spec: ChartSpec = {
      mark: 'bar',
      data: ['A', 'B', 'C', 'D'].map((name, i) => ({ name, price: i < missing ? null : i })),
      encoding: {
        x: { field: 'name', type: 'nominal' },
        y: { field: 'price', type: 'quantitative' },
      },
    };
    const layout = compileChart(spec, { width: 680, height: 400 });
    expect(
      diagnoseChart(spec, layout)
        .filter((d) => d.code === 'data.missing')
        .map((d) => d.message),
    ).toEqual([message]);
  });
});

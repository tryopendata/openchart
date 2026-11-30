import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';

const options = { width: 680, height: 400 };
const spec: ChartSpec = {
  mark: 'bar',
  data: [
    { category: 'A', value: 10, panel: 'North' },
    { category: 'B', value: 20, panel: 'South' },
  ],
  encoding: {
    x: { field: 'category', type: 'nominal' },
    y: { field: 'value', type: 'quantitative' },
  },
};

describe('unplaced annotation scaffold', () => {
  it('includes an empty list on a plain chart', () => {
    expect(compileChart(spec, options).unplacedAnnotations).toEqual([]);
  });

  it('includes an empty list on a faceted chart', () => {
    const layout = compileChart(
      {
        ...spec,
        encoding: { ...spec.encoding, facet: { field: 'panel', type: 'nominal' } },
      },
      options,
    );
    expect(layout.facet?.panels).toHaveLength(2);
    expect(layout.unplacedAnnotations).toEqual([]);
  });

  it('includes an empty list on a layered chart', () => {
    expect(
      compileLayer({ layer: [spec, { ...spec, mark: 'point' }] }, options).unplacedAnnotations,
    ).toEqual([]);
  });
});

/** Domain fitting and diagnostics for reference lines. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart, diagnoseChart } from '../../index';
import { referenceExtentRows } from '../reference-extent';
import { buildPositionalScale } from '../scales';

function fitted(domainMax?: number) {
  return buildPositionalScale(
    { field: 'value', type: 'quantitative', scale: { domainMax, zero: false } },
    [{ value: 20 }, { value: 35 }],
    300,
    0,
    'line',
    'y',
  );
}

it('refits only for a reference past the free end', () => {
  const rows = referenceExtentRows(
    [5, 400].map((y) => ({ type: 'refline', y })),
    'y',
    fitted(36),
  );
  expect(rows).toEqual([{ value: 5 }]);
});

it('skips a refit for in-domain and invalid lines', () => {
  const rows = referenceExtentRows(
    [20, 30, 35, NaN, 'abc'].map((y) => ({ type: 'refline', y })),
    'y',
    fitted(),
  );
  expect(rows).toEqual([]);
});

it('reports the bounds of a log axis without inversion noise', () => {
  const spec: ChartSpec = {
    mark: 'point',
    data: [
      { x: 1, value: 10 },
      { x: 2, value: 100 },
    ],
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'value', type: 'quantitative', scale: { type: 'log', domain: [1, 1000] } },
    },
    annotations: [{ type: 'refline', y: 1500, label: 'Target' }],
  };
  const layout = compileChart(spec, { width: 680, height: 400 });
  const messages = diagnoseChart(spec, layout)
    .filter((d) => d.code === 'annotations.unplaced')
    .map((d) => d.message);
  expect(messages).toEqual([
    'Annotation 1 ("Target") is not drawn: 1500 is outside the y axis domain (1 to 1000).',
  ]);
});

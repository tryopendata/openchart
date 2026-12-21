import { expect, it } from 'vitest';
import { compileChart, validateSpec } from '../../index';

const options = { width: 660, height: 420 };

const data = ['A', 'B', 'C', 'D'].map((k, i) => ({ k, v: i + 2 }));
const encoding = {
  x: { field: 'k', type: 'ordinal' },
  y: { field: 'v', type: 'quantitative' },
  color: { field: 'k', type: 'nominal' },
  size: { field: 'v', type: 'quantitative' },
};
it.each([
  ['color', 'size'],
  ['size', 'categorical'],
] as const)('excludes only %s when a combined legend is enabled', (channel, remaining) => {
  const spec = {
    data,
    mark: 'point',
    legend: { show: true },
    encoding: { ...encoding, [channel]: { ...encoding[channel], legend: null } },
  };
  expect(validateSpec(spec).errors).toEqual([]);
  expect(compileChart(spec, options).legends.map((l) => l.type)).toEqual([remaining]);
});

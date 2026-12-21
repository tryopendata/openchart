import { expect, it } from 'vitest';
import { recommendCompositions, runTransforms, validateSpec } from '../../index';

const data = [
  { x: 1, y: 2 },
  { x: 2, y: 4 },
];
const transform = [
  { window: [{ op: 'lag' as const, field: 'x', offset: -1, as: 'z' }], sort: [{ field: 'x' }] },
];
it('identifies an invalid offset relative to each public input', () => {
  const chart = {
    mark: 'point',
    data,
    transform,
    encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
  };
  expect(validateSpec(chart).errors.map((e) => e.path)).toEqual(['/transform/0/window/0/offset']);
  expect(() => runTransforms(data, transform)).toThrow('/0/window/0/offset');
});
it('rejects a missing optional series before suggesting a figure', () => {
  expect(
    recommendCompositions(data, 'relationships', {
      measure: 'x',
      secondMeasure: 'y',
      series: 'unknown',
    }),
  ).toMatchObject({ recommendations: [], missingRoles: ['series'] });
});

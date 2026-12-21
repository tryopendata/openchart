import { expect, it } from 'vitest';
import { compileChart, validateSpec } from '../../index';

const options = { width: 660, height: 420 };

const data = [
  { x: 1, y: 2 },
  { x: 2, y: 4 },
  { x: 10, y: 8 },
];
const encoding = {
  x: { field: 'x', type: 'quantitative' },
  y: { field: 'y', type: 'quantitative' },
};
it('spaces a numeric line proportionally', () => {
  const [line] = compileChart({ data, mark: 'line', encoding }, options).marks;
  if (line.type !== 'line') throw new Error('Expected a line');
  const [a, b, c] = line.points;
  expect((c.x - b.x) / (b.x - a.x)).toBeCloseTo(8);
});
it('rejects a calculation reading a field created later in the pipeline', () => {
  const spec = {
    mark: 'point',
    data,
    encoding,
    transform: [
      { calculate: { op: '*', field: 'later', value: 2 }, as: 'first' },
      { calculate: { op: '*', field: 'x', value: 2 }, as: 'later' },
    ],
  };
  expect(validateSpec(spec).errors.map((e) => e.path)).toEqual(['/transform/0/calculate/field']);
});
it('points to a nominal theta when its type was inferred', () => {
  const spec = {
    mark: 'arc',
    data: [{ name: 'North' }, { name: 'South' }],
    encoding: { theta: { field: 'name' }, color: { field: 'name', type: 'nominal' } },
  };
  expect(validateSpec(spec).errors).toEqual([
    expect.objectContaining({
      path: expect.stringMatching(/^\/encoding\/theta(\/field|\/type)?$/),
    }),
  ]);
});

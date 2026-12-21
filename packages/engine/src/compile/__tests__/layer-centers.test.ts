import { expect, it } from 'vitest';
import { compileChart, validateSpec } from '../../index';

const options = { width: 660, height: 420 };

const data = ['A', 'B', 'C', 'D'].map((k, i) => ({ k, v: i + 2 }));
const encoding = { x: { field: 'k', type: 'ordinal' }, y: { field: 'v', type: 'quantitative' } };
const spec = { data, encoding, layer: [{ mark: 'line' }, { mark: 'point' }] };
it('aligns every point with a categorical line vertex', () => {
  const [line, ...points] = compileChart(spec, options).marks;
  if (line.type !== 'line') throw new Error('Expected a line');
  expect(points.map((m) => m.type === 'point' && [m.cx, m.cy])).toEqual(
    line.points.map((p) => [expect.closeTo(p.x, 6), expect.closeTo(p.y, 6)]),
  );
});
it('rejects a third axis on a nested independent layer', () => {
  const three = {
    ...spec,
    resolve: { scale: { y: 'independent' } },
    layer: [...spec.layer, { layer: [{ mark: 'point' }] }],
  };
  expect(validateSpec(three).errors.map((e) => e.path)).toEqual(['/resolve/scale/y']);
});

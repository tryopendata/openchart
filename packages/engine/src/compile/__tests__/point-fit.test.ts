import { expect, it } from 'vitest';
import { compileChart } from '../../index';

it('draws a regression only at the author’s request', () => {
  const data = [
    { x: 1, y: 2 },
    { x: 2, y: 4 },
    { x: 3, y: 8 },
  ];
  const encoding = {
    x: { field: 'x', type: 'quantitative' },
    y: { field: 'y', type: 'quantitative' },
  };
  const draw = (mark: unknown) =>
    compileChart({ mark, data, encoding }, { width: 500, height: 350 }).marks.map((m) => m.type);
  expect(draw({ type: 'point', trendline: true })).toEqual(['line', 'point', 'point', 'point']);
  expect(draw('point')).toEqual(['point', 'point', 'point']);
});

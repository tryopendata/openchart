import { expect, it } from 'vitest';
import { clearRenderers, compileChart, registerChartRenderer } from '../../index';

it('keeps built-ins after a clear and ignores a stale disposer', () => {
  const spec = {
    mark: 'bar',
    data: [
      { x: 'A', y: 1 },
      { x: 'B', y: 3 },
      { x: 'C', y: 4 },
    ],
    encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
  };
  const draw = () => compileChart(spec, { width: 640, height: 400 }).marks;
  const baseline = draw();
  expect(baseline.map((m) => m.type)).toEqual(['rect', 'rect', 'rect']);
  const empty = () => [];
  const old: unknown = registerChartRenderer('bar:vertical', empty);
  try {
    clearRenderers();
    expect(draw()).toEqual(baseline);
    const current: unknown = registerChartRenderer('bar:vertical', empty);
    if (typeof old !== 'function' || typeof current !== 'function')
      throw new Error('Missing disposer');
    old();
    expect(draw()).toEqual([]);
    current();
    current();
    expect(draw()).toEqual(baseline);
  } finally {
    clearRenderers();
  }
});

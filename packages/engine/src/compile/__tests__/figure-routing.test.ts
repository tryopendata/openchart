import { expect, it } from 'vitest';
import { compile, compileChart, validateSpec } from '../../index';

const data = [
  { x: 'A', y: 2 },
  { x: 'B', y: 4 },
  { x: 'C', y: 8 },
];
const encoding = { x: { field: 'x', type: 'ordinal' }, y: { field: 'y', type: 'quantitative' } };
const figure = { data, encoding, layer: [{ mark: 'line' }, { layer: [{ mark: 'point' }] }] };
it('renders every layer with or without diagnostics', () => {
  const options = { width: 640, height: 400 };
  const layout = compileChart(figure, options);
  expect(layout.marks.map((m) => m.type)).toEqual(['line', 'point', 'point', 'point']);
  expect(compileChart(figure, { ...options, onDiagnostic: () => {} })).toEqual(layout);
});
it('warns about first-leaf inspection', () => {
  expect(compile(figure).warnings).toEqual([expect.stringContaining('compileChart')]);
});
it('names the author of a facet that would lose the overlay', () => {
  const spec = { ...figure, encoding: { ...encoding, column: { field: 'x', type: 'ordinal' } } };
  expect(validateSpec(spec).errors.map((e) => e.path)).toEqual(['/encoding/column']);
});

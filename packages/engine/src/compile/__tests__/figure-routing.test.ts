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
it.each([{ x: 2, y: 4 }, {}])('requires a single axis for a reference line %j', (axes) => {
  const annotation = { type: 'refline', ...axes };
  const spec = { mark: 'bar', data, encoding, annotations: [annotation] };
  expect(validateSpec(spec).errors).toEqual([
    expect.objectContaining({
      path: '/annotations/0',
      suggestion: expect.stringContaining('exactly one'),
    }),
  ]);
  expect(validateSpec({ ...spec, annotations: [{ type: 'refline', y: 0 }] }).errors).toEqual([]);
});
it.each([
  [{ mark: { type: 'bar', color: 'red' } }, '/mark/color', 'encoding.color'],
  [{ legend: { orient: 'right' } }, '/legend/orient', 'legend.position'],
  [{ transform: [{ filter: 'datum.y > 0' }] }, '/transform/0/filter', 'predicate'],
  [{ mark: 'rule', encoding: { y: { datum: 0 } } }, '/encoding/y', 'refline'],
] as const)('suggests an authored repair for %j', (change, path, repair) => {
  const errors = validateSpec({ mark: 'bar', data, encoding, ...change }).errors;
  expect(errors).toContainEqual(
    expect.objectContaining({ path, suggestion: expect.stringContaining(repair) }),
  );
});

it('leaves an inherited order intact when an earlier sibling does not draw areas', () => {
  const source = {
    ...figure,
    encoding: { ...encoding, order: { field: 'y', type: 'quantitative' } },
    layer: [{ mark: 'line' }, { mark: 'area' }],
  };
  const before = structuredClone(source);
  compileChart(source, { width: 600, height: 400 });
  expect(source).toEqual(before);
});

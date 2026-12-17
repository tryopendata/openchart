/** A fieldless count uses every effective grouping channel, even across layer boundaries. */
import { expect, it } from 'vitest';
import { compileLayer, validateSpec } from '../../index';

const data = [
  { region: 'North', team: 'a' },
  { region: 'South', team: 'b' },
  { region: 'North', team: 'a' },
  { region: 'North', team: 'b' },
];
const x = { field: 'region', type: 'nominal' };
const color = { field: 'team', type: 'nominal' };
const y = { aggregate: 'count' };
const mark = 'bar';
const options = { width: 640, height: 400 };

for (const [name, spec] of [
  ['leaf count', { data, encoding: { x, color }, layer: [{ mark, encoding: { y } }] }],
  ['parent count', { data, encoding: { y }, layer: [{ mark, encoding: { x, color } }] }],
  [
    'nested count',
    { data, encoding: { x }, layer: [{ encoding: { color }, layer: [{ mark, encoding: { y } }] }] },
  ],
  [
    'overridden region',
    {
      data,
      encoding: { x: color, color },
      layer: [{ mark, encoding: { x, y } }],
    },
  ],
] as const) {
  it(`groups a ${name} using inherited and overridden fields`, () => {
    const before = structuredClone(spec);
    // Count shorthand is an authored JSON form that expands to a channel with a field.
    const render = (input: unknown) =>
      compileLayer(input as Parameters<typeof compileLayer>[0], options).marks;
    const reference = render({ layer: [{ data, mark, encoding: { x, y, color } }] });
    const marks = render(spec);
    expect(marks).toEqual(reference);
    expect(validateSpec(spec).errors).toEqual([]);
    expect(marks.map((m) => (m.type === 'rect' ? m.data : m.type))).toEqual([
      { region: 'North', team: 'a', __count: 2 },
      { region: 'North', team: 'b', __count: 1 },
      { region: 'South', team: 'b', __count: 1 },
    ]);
    expect(spec).toEqual(before);
  });
}

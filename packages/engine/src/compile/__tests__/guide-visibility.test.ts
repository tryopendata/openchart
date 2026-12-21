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

it.each([
  'shared',
  'independent',
] as const)('lays out keys requested on a later %s layer and obeys root suppression', (y) => {
  const figure = {
    data,
    encoding: { x: encoding.x, y: encoding.y },
    resolve: { scale: { y } },
    layer: [
      { mark: 'line' },
      {
        mark: 'point',
        encoding: {
          size: encoding.size,
          color: { ...encoding.color, legend: { position: 'bottom' } },
        },
      },
    ],
  };
  const rendered = compileChart(figure, options);
  expect(rendered.legends.map((l) => [l.type, l.position])).toEqual([
    ['categorical', 'bottom'],
    ['size', 'right'],
  ]);
  expect(rendered.legend).toMatchObject({
    entries: data.map((row) => expect.objectContaining({ label: row.k })),
  });
  const hidden = compileChart({ ...figure, legend: { show: false } }, options);
  expect(hidden.legends).toEqual([]);
  expect(hidden.legend).toMatchObject({ entries: [] });
});

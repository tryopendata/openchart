/** Which authored groups survive an aggregate and remain distinguishable on screen. */
import type { Transform } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { normalizeCheckedChart } from '../../compiler/chart-kind';
import { validateMeasures, validatePreparedMeasures } from '../../compiler/measure-plan';
import type { ValidationError } from '../../compiler/types';
import { compileChart, runTransforms, validateSpec } from '../../index';

const options = { width: 660, height: 420 };
const data = [
  { cat: 'A', team: 'red', v: 2, n: 1 },
  { cat: 'A', team: 'blue', v: 8, n: 2 },
];
const category = { field: 'cat', type: 'nominal' };
const team = { field: 'team', type: 'nominal' };
const numeric = { field: 'n', type: 'quantitative' };
const total = { field: 'v', type: 'quantitative', aggregate: 'sum' };
const vertical = { x: category, y: total };
const horizontal = { x: total, y: category };
const seriesRepair =
  'Use nominal or ordinal color for separate series, or remove the extra grouping field.';

for (const [name, encoding] of [
  ['vertical', vertical],
  ['horizontal', horizontal],
] as const) {
  it(`shows one ${name} total without a series and stacks two visible color groups`, () => {
    const plain = compileChart({ mark: 'bar', data, encoding }, options);
    expect(plain.marks.map((m) => [m.type, m.aria?.label])).toEqual([['rect', 'A: 10']]);
    const split = compileChart(
      { mark: 'bar', data, encoding: { ...encoding, color: { field: 'team' } } },
      options,
    );
    expect(split.marks.map((m) => [m.type, m.aria?.label])).toEqual([
      ['rect', 'A, red: 2'],
      ['rect', 'A, blue: 8'],
    ]);
    const [red, blue] = split.marks;
    if (red.type !== 'rect' || blue.type !== 'rect') throw new Error('Expected two rectangles');
    if (name === 'vertical') {
      expect(blue.y + blue.height).toBeCloseTo(red.y);
      expect(blue.height).toBeCloseTo(4 * red.height);
    } else {
      expect(red.x + red.width).toBeCloseTo(blue.x);
      expect(blue.width).toBeCloseTo(4 * red.width);
    }
  });

  const axis = name === 'vertical' ? 'y' : 'x';
  const signed = [
    { cat: 'A', team: 'red', v: -3 },
    { cat: 'A', team: 'red', v: 1 },
    { cat: 'A', team: 'blue', v: 8 },
    { cat: 'A', team: 'gold', v: -4 },
    { cat: 'A', team: 'gray', v: 3 },
    { cat: 'A', team: 'gray', v: -3 },
  ];
  function splitSums(stack?: boolean | 'normalize' | 'center' | null) {
    return compileChart(
      {
        mark: 'bar',
        data: signed,
        encoding: {
          ...encoding,
          color: team,
          [axis]: stack === undefined ? total : { ...total, stack },
        },
      },
      options,
    );
  }

  it.each([undefined, true])(`keeps both signs and zero in ${name} sums with stack %s`, (stack) => {
    const layout = splitSums(stack);
    const scale = name === 'vertical' ? layout.yInvert : layout.xInvert;
    expect([scale?.topData, scale?.bottomData]).toEqual([-6, 8]);
    // Compare endpoints in data units, including the second negative segment.
    const { x, y, width, height } = layout.area;
    expect(
      layout.marks.map((mark) => {
        if (mark.type !== 'rect') throw new Error('Expected a bar');
        const start =
          name === 'vertical' ? (y + height - mark.y - mark.height) / height : (mark.x - x) / width;
        const length = name === 'vertical' ? mark.height / height : mark.width / width;
        return [mark.aria?.label, 14 * start - 6, 14 * (start + length) - 6];
      }),
    ).toEqual([
      ['A, red: −2', expect.closeTo(-2, 6), expect.closeTo(0, 6)],
      ['A, blue: 8', expect.closeTo(0, 6), expect.closeTo(8, 6)],
      ['A, gold: −4', expect.closeTo(-6, 6), expect.closeTo(-2, 6)],
      ['A, gray: 0', expect.closeTo(8, 6), expect.closeTo(8, 6)],
    ]);
  });

  it.each([
    'normalize',
    'center',
  ] as const)(`reports unsupported signed ${name} %s stacks and keeps grouped sums`, (stack) => {
    expect(() => splitSums(stack)).toThrow(
      expect.objectContaining({
        code: 'INVALID_SPEC',
        errors: [
          {
            code: 'ENCODING_MISMATCH',
            path: `/encoding/${axis}/stack`,
            message: `Stack "${stack}" requires nonnegative bar totals, received -2.`,
            suggestion: `Set stack: null on encoding.${axis} to show signed values separately.`,
          },
        ],
      }),
    );
    expect(splitSums(null).marks.map((m) => m.aria?.label)).toEqual([
      'A, red: −2',
      'A, blue: 8',
      'A, gold: −4',
      'A, gray: 0',
    ]);
  });

  it(`rejects a detail-only split on a ${name} bar`, () => {
    const spec = { mark: 'bar', data, encoding: { ...encoding, detail: team } };
    expect(validateSpec(spec).errors).toEqual([
      {
        code: 'ENCODING_MISMATCH',
        path: '/encoding/detail/field',
        message: 'Field "team" would split a bar into groups without a distinct band or series.',
        suggestion: seriesRepair,
      },
    ]);
    expect(() => compileChart(spec, options)).toThrow('/encoding/detail/field');
  });
}

it('allows a grouping field in detail, tooltip, description and a condition without extra groups', () => {
  const spec = {
    mark: 'bar',
    data,
    encoding: {
      ...vertical,
      color: team,
      detail: team,
      tooltip: team,
      description: category,
      opacity: { condition: { test: { field: 'cat', equal: 'A' }, value: 1 }, value: 0.4 },
    },
  };
  expect(validateSpec(spec).errors).toEqual([]);
  expect(compileChart(spec, options).marks.map((m) => m.type === 'rect' && m.data)).toEqual([
    { cat: 'A', team: 'red', __sum_v: 2 },
    { cat: 'A', team: 'blue', __sum_v: 8 },
  ]);
});

it.each([
  'color',
  'size',
  'opacity',
])('rejects an additional bar group from quantitative %s', (channel) => {
  const spec = { mark: 'bar', data, encoding: { ...vertical, [channel]: numeric } };
  expect(validateSpec(spec).errors.map((e) => [e.path, e.suggestion])).toEqual([
    [`/encoding/${channel}/field`, seriesRepair],
  ]);
});

it('reports every consumer of a discarded field including a nested condition', () => {
  const spec = {
    mark: 'bar',
    data,
    encoding: {
      ...vertical,
      tooltip: [category, { field: 'v', type: 'quantitative' }],
      description: team,
      key: team,
      opacity: {
        condition: [{ test: { not: { or: [{ field: 'team', equal: 'red' }] } }, value: 1 }],
        value: 0.5,
      },
    },
  };
  expect(validateSpec(spec).errors.map((e) => [e.code, e.path])).toEqual([
    ['ENCODING_MISMATCH', '/encoding/tooltip/1/field'],
    ['ENCODING_MISMATCH', '/encoding/description/field'],
    ['ENCODING_MISMATCH', '/encoding/key/field'],
    ['ENCODING_MISMATCH', '/encoding/opacity/condition/0/test/not/or/0/field'],
  ]);
});

it.each([
  ['bar', { ...vertical, tooltip: [category, { ...total, aggregate: 'mean' }] }, 'tooltip/1'],
  ['bar', { ...vertical, tooltip: { ...numeric, aggregate: 'sum' } }, 'tooltip'],
  ['bar', { ...vertical, opacity: { ...numeric, aggregate: 'sum' } }, 'opacity'],
  ['circle', horizontal, 'x'],
] as const)('rejects an unsupported %s measure at %j', (mark, encoding, path) => {
  const spec = { mark, data, encoding };
  expect(validateSpec(spec).errors.map((e) => [e.path, e.suggestion])).toEqual([
    [
      `/encoding/${path}/aggregate`,
      'Use an explicit aggregate transform with named outputs and encode those fields.',
    ],
  ]);
});

it.each([
  ['bar', { ...vertical, color: team }, '["n","cat","team"]'],
  ['point', { x: total, y: { ...total, aggregate: 'mean' }, key: team }, '["n","team"]'],
] as const)('suggests time and identity groups for a timed %s', (mark, encoding, fields) => {
  const spec = { mark, data, encoding: { ...encoding, time: numeric } };
  const paths =
    mark === 'bar' ? ['/encoding/y/aggregate'] : ['/encoding/x/aggregate', '/encoding/y/aggregate'];
  expect(validateSpec(spec).errors).toEqual(
    paths.map((path) => ({
      code: 'ENCODING_MISMATCH',
      path,
      message: 'An inline aggregate would lose playback identity.',
      suggestion: `Use an explicit aggregate transform with groupby: ${fields} to retain time and identity.`,
    })),
  );
});

const transform: Transform[] = [
  { aggregate: [{ op: 'sum', field: 'v', as: 'amount' }], groupby: ['cat', 'team'] },
];
const amount = { field: 'amount', type: 'quantitative' };
const explicit = { mark: 'bar', data, transform, encoding: { x: category, y: amount } };

it('rejects explicit grouping by a field shown only as detail', () => {
  const errors: ValidationError[] = [];
  validateMeasures({ ...explicit, encoding: { ...explicit.encoding, detail: team } }, errors);
  expect(errors.map((e) => [e.path, e.suggestion])).toEqual([
    ['/encoding/detail/field', seriesRepair],
  ]);
});

function preparedErrors(
  rows: Record<string, unknown>[],
  encoding: Record<string, unknown>,
  steps = transform,
) {
  const spec = { ...explicit, data: rows, encoding, transform: steps };
  const normalized = normalizeCheckedChart(spec).spec;
  return validatePreparedMeasures({ ...normalized, data: runTransforms(rows, steps) }, spec);
}

it('checks hidden subdivisions on final aggregate rows while preserving ordinary overlays', () => {
  expect(preparedErrors(data, explicit.encoding)).toEqual([
    {
      code: 'ENCODING_MISMATCH',
      path: '/transform/0/groupby/1',
      message: 'Multiple aggregate rows occupy the same bar in one panel.',
      suggestion: seriesRepair,
    },
  ]);
  expect(
    preparedErrors(data, explicit.encoding, [
      ...transform,
      { filter: { field: 'team', equal: 'red' } },
    ]),
  ).toEqual([]);
  expect(
    preparedErrors(data, { x: category, y: { field: 'v', type: 'quantitative' } }, []),
  ).toEqual([]);
  expect(preparedErrors(data, { ...explicit.encoding, color: team })).toEqual([]);
  expect(preparedErrors(data, { ...explicit.encoding, row: team })).toEqual([]);
});

it.each([
  ['x', 'cat', explicit.encoding],
  ['y', 'cat', { x: amount, y: category }],
  ['color', 'team', { ...explicit.encoding, color: team }],
  ['column', 'team', { ...explicit.encoding, column: team }],
] as const)('points to %s when distinct groups render as the same category', (channel, field, encoding) => {
  const rows = [
    { cat: 'A', team: 'red', v: 2, [field]: 1 },
    { cat: 'A', team: 'red', v: 8, [field]: '1' },
  ];
  expect(preparedErrors(rows, encoding)).toEqual([
    {
      code: 'ENCODING_MISMATCH',
      path: `/encoding/${channel}/field`,
      message: `Different values of "${field}" map to the same bar identity.`,
      suggestion: 'Normalize categories to a single type and representation before grouping.',
    },
  ]);
});

it('keeps row counts independent of discarded area ordering fields', () => {
  const spec = {
    mark: 'area',
    data,
    encoding: { x: { ...category, type: 'ordinal' }, y: { aggregate: 'count' }, order: team },
  };
  expect(validateSpec(spec).errors.map((e) => [e.code, e.path])).toEqual([
    ['ENCODING_MISMATCH', '/encoding/order/field'],
  ]);
});

it('rejects a decorative point field that would split a total', () => {
  const spec = {
    mark: 'point',
    data,
    encoding: { x: total, y: { ...total, aggregate: 'mean' }, opacity: numeric },
  };
  expect(validateSpec(spec).errors.map((e) => [e.code, e.path])).toEqual([
    ['ENCODING_MISMATCH', '/encoding/opacity/field'],
  ]);
});

it('compares both numeric edges for aggregate intervals', () => {
  const encoding = {
    x: { field: 'lo', type: 'quantitative' },
    x2: { field: 'hi', type: 'quantitative' },
    y: amount,
  };
  const steps: Transform[] = [
    { aggregate: [{ op: 'sum', field: 'v', as: 'amount' }], groupby: ['lo', 'hi'] },
  ];
  const first = { lo: 1, hi: 2, v: 3 };
  expect(preparedErrors([first, { lo: 1, hi: 3, v: 4 }], encoding, steps)).toEqual([]);
  expect(
    preparedErrors([first, { lo: 1, hi: '2.0', v: 4 }], encoding, steps).map((e) => e.path),
  ).toEqual(['/encoding/x2/field']);
});

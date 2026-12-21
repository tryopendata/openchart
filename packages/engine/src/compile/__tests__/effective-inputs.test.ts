import { expect, it } from 'vitest';
import { compile, compileChart, validateSpec } from '../../index';

const options = { width: 640, height: 420, onWarn() {} };
const data = [
  { k: 'A', v: 98 },
  { k: 'B', v: 1 },
  { k: 'C', v: 1 },
];
const x = { field: 'k', type: 'nominal' };
const y = { field: 'v', type: 'quantitative' };

it.each([
  false,
  true,
])('clips temporal positions as an inclusive range in a layered chart (authored domain %s)', (explicit) => {
  const dates = ['2025-01-01', '2025-01-02', '2025-01-03', '2025-01-04'];
  const spec = {
    data: dates.map((k, v) => ({ k, v })),
    layer: [{ mark: 'line' }, { mark: 'point' }],
    encoding: {
      x: {
        field: 'k',
        type: 'temporal',
        scale: { clip: true, ...(explicit ? { domain: ['2025-01-02', '2025-01-04'] } : {}) },
      },
      y,
    },
  };
  const marks = compileChart(spec, options).marks;
  const expected = explicit ? dates.slice(1) : dates;
  expect(marks.flatMap((m) => (m.type === 'point' ? [m.data?.k] : []))).toEqual(expected);
  expect(marks.find((m) => m.type === 'line')?.points).toMatchObject(
    expected.map((k) => ({ row: { k } })),
  );
});

it('buckets waffle shares after filtering and keeps source categories inspectable', () => {
  const spec = {
    data,
    mark: { type: 'waffle', other: 0.05 },
    encoding: { theta: y, color: x },
    transform: [{ filter: { field: 'k', equal: 'B' } }],
  };
  const result = compile(spec);
  expect(result.spec).toMatchObject({ data });
  const layout = compileChart(spec, options);
  expect([...new Set(layout.marks.flatMap((m) => (m.type === 'rect' ? [m.data?.k] : [])))]).toEqual(
    ['B'],
  );
  expect(layout.legends).toMatchObject([{ entries: [{ label: 'B' }] }]);
});

function rejection(input: unknown, path: string) {
  const result = validateSpec(input);
  expect(result).toMatchObject({
    valid: false,
    spec: null,
    errors: [expect.objectContaining({ path, suggestion: expect.any(String) })],
  });
  expect(() => compileChart(input, options)).toThrow(path);
}

it('rejects an object category before computing an aggregate identity', () => {
  rejection(
    {
      data: [{ k: { toString: null }, v: 1 }],
      mark: 'bar',
      encoding: { x, y: { ...y, aggregate: 'sum' } },
    },
    '/encoding/x/field',
  );
});

it.each(['x2', 'y2'])('does not subdivide line sums by an invisible %s', (axis) => {
  rejection(
    { data, mark: 'line', encoding: { x: y, y: { ...y, aggregate: 'sum' }, [axis]: x } },
    `/encoding/${axis}/field`,
  );
});

it('checks a fieldless count against categorical channel rules', () => {
  rejection(
    { data, mark: 'circle', encoding: { x: y, y: { aggregate: 'count' } } },
    '/encoding/y/aggregate',
  );
});

it('attributes a conflict caused by a legend-only override to the override', () => {
  rejection(
    {
      data,
      mark: 'point',
      encoding: { x, y, color: { ...x, legend: { position: 'right' } } },
      overrides: { compact: { legend: { position: 'bottom' } } },
    },
    '/overrides/compact/legend/position',
  );
});

it('keeps the authored stack path when the active measure field changes', () => {
  const spec = {
    data: [
      { k: 'A', v: 2, loss: -2, t: 'a' },
      { k: 'A', v: 8, loss: 8, t: 'b' },
    ],
    encoding: { x, y: { ...y, aggregate: 'sum', stack: 'normalize' }, color: { field: 't' } },
    layer: [{ mark: 'bar', overrides: { compact: { encoding: { y: { field: 'loss' } } } } }],
  };
  expect(validateSpec(spec).errors).toEqual([]);
  expect(() => compileChart(spec, { ...options, width: 340 })).toThrow('\n/encoding/y/stack:');
});

it.each([
  'unit',
  'wrapper',
  'facet',
])('keeps a readable %s table header when an aggregate axis is hidden', (kind) => {
  const encoding = {
    x,
    y: { ...y, aggregate: 'sum', axis: { title: '' } },
    ...(kind === 'facet' ? { column: x } : {}),
  };
  const spec =
    kind === 'wrapper'
      ? { data, encoding, layer: [{ mark: 'bar' }] }
      : { data, encoding, mark: 'bar' };
  const layout = compileChart(spec, options);
  expect(layout.a11y.dataTableFallback).toEqual([
    ['k', 'Sum of v'],
    ['A', 98],
    ['B', 1],
    ['C', 1],
  ]);
});

it('rejects an unusable time identity before grouping bar frames', () => {
  rejection(
    {
      mark: 'bar',
      data: [{ k: 'A', v: 2, t: { toString: null } }],
      transform: [{ aggregate: [{ op: 'sum', field: 'v', as: 'total' }], groupby: ['k', 't'] }],
      encoding: {
        x,
        y: { field: 'total', type: 'quantitative' },
        time: { field: 't', type: 'ordinal' },
      },
    },
    '/encoding/time/field',
  );
});

it('rejects an empty size range at its owner before sharing radii', () => {
  const point = { mark: 'point', encoding: { x: y, y, size: y } };
  rejection(
    {
      layer: [
        {
          ...point,
          data: [{ v: 1 }, { v: 2 }],
          encoding: { ...point.encoding, size: { ...y, scale: { range: [] } } },
        },
        { ...point, data: [{ v: 3 }, { v: 4 }] },
      ],
    },
    '/layer/0/encoding/size/scale/range',
  );
});

it('reports a signed interval instead of dropping the negative bin in a normalized stack', () => {
  const spec = {
    mark: 'bar',
    data: [
      { k: 'A', lo: 0, hi: 1, v: -2 },
      { k: 'A', lo: 1, hi: 2, v: 4 },
    ],
    encoding: {
      x: { field: 'lo', type: 'quantitative' },
      x2: { field: 'hi', type: 'quantitative' },
      color: x,
      y: { ...y, stack: 'normalize' },
    },
  };
  expect(() => compileChart(spec, options)).toThrow(/\/encoding\/y\/stack:.*nonnegative.*-2/);
  const layout = compileChart(
    { ...spec, encoding: { ...spec.encoding, y: { ...y, stack: null } } },
    options,
  );
  expect(layout.marks.flatMap((m) => (m.type === 'rect' ? [m.data?.v] : []))).toEqual([-2, 4]);
});

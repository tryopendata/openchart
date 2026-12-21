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
  expect(marks.flatMap((m) => (m.type === 'line' ? m.points.map((p) => p.row?.k) : []))).toEqual(
    expected,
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
  expect(result.spec.data).toEqual(data);
  const layout = compileChart(spec, options);
  expect([...new Set(layout.marks.flatMap((m) => (m.type === 'rect' ? [m.data?.k] : [])))]).toEqual(
    ['B'],
  );
  expect(layout.legends.flatMap((l) => l.entries.map((e) => e.label))).toEqual(['B']);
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

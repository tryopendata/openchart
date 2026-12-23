/** Population and sample spread as chart authors see them: bars, labels, order and rewrites. */
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer, validateSpec } from '../../index';

const options = { width: 660, height: 420 };
const measured = { field: 'v', type: 'quantitative' };

/**
 * Population variance ranks B (36) over A (25). The smaller group gains more from n - 1, so sample
 * variance ranks A (50) over B (48). C has one value and D has equal ones.
 */
const uneven = [
  { k: 'C', v: 3 },
  ...[0, 10].map((v) => ({ k: 'A', v })),
  ...[0, 0, 12, 12].map((v) => ({ k: 'B', v })),
  ...[4, 4].map((v) => ({ k: 'D', v })),
];

function chart(aggregate: string, sort?: unknown) {
  return {
    mark: 'bar',
    data: uneven,
    encoding: { x: { field: 'k', type: 'nominal', sort }, y: { field: 'v', aggregate } },
  };
}

function bars(spec: unknown) {
  return compileChart(spec, options).marks.flatMap((mark) =>
    mark.type === 'rect' ? [mark.data] : [],
  );
}

function order(spec: unknown) {
  return compileChart(spec, options).axes.x?.ticks.map((tick) => tick.label);
}

describe('inline spread measures', () => {
  it.each([
    ['variancep', 2500],
    ['stdevp', 50],
    ['sampleVariance', 5000],
    ['sampleStdev', 70.710678],
  ])('draws %s of 100 and 200', (aggregate, value) => {
    const data = [100, 200].map((v) => ({ k: 'A', v }));
    expect(bars({ ...chart(aggregate), data })).toEqual([
      { k: 'A', [`__${aggregate}_v`]: expect.closeTo(value, 6) },
    ]);
  });

  it.each([
    ['variance', 'Variance of v'],
    ['variancep', 'Variance of v'],
    ['stdev', 'Stdev of v'],
    ['stdevp', 'Stdev of v'],
    ['sampleVariance', 'Sample variance of v'],
    ['sampleStdev', 'Sample stdev of v'],
  ])('labels a %s tooltip value "%s"', (aggregate, title) => {
    const layout = compileChart(chart(aggregate), options);
    const labels = [...layout.tooltipDescriptors.values()].flatMap((tooltip) =>
      tooltip.fields.map((field) => field.label),
    );
    expect(new Set(labels)).toEqual(new Set([title]));
  });

  it('draws no bar for a singleton sample but keeps its measured population zero', () => {
    expect(bars(chart('sampleVariance'))).toEqual([
      { k: 'A', __sampleVariance_v: 50 },
      { k: 'B', __sampleVariance_v: 48 },
      { k: 'D', __sampleVariance_v: 0 },
    ]);
    expect(bars(chart('variancep')).find((row) => row.k === 'C')).toEqual({
      k: 'C',
      __variancep_v: 0,
    });
  });

  it('rejects a misspelled statistic at its pointer', () => {
    const { errors } = validateSpec(chart('sampleVarience'));
    expect(errors.map(({ path }) => path)).toEqual(['/encoding/y/aggregate']);
    expect(errors[0].suggestion).toContain('Did you mean "sampleVariance"?');
  });
});

describe('ranking by a spread statistic', () => {
  it.each([
    ['variance', ['B', 'A', 'C', 'D']],
    ['variancep', ['B', 'A', 'C', 'D']],
    ['stdevp', ['B', 'A', 'C', 'D']],
    ['sampleVariance', ['A', 'B', 'D', 'C']],
    ['sampleStdev', ['A', 'B', 'D', 'C']],
  ])('orders categories by descending %s', (op, expected) => {
    expect(order(chart('mean', { field: 'v', op, order: 'descending' }))).toEqual(expected);
    expect(order(chart(op, '-y'))).toEqual(expected);
  });

  it('puts undefined statistics last in both orders, in order of appearance', () => {
    const data = [{ k: 'E', v: 9 }, ...uneven, { k: 'F', v: null }];
    const by = (direction: string) =>
      order({ ...chart('max', { field: 'v', op: 'sampleVariance', order: direction }), data });
    expect(by('ascending')).toEqual(['D', 'B', 'A', 'E', 'C', 'F']);
    expect(by('descending')).toEqual(['A', 'B', 'D', 'E', 'C', 'F']);
  });
});

const lowSpread = { test: { field: 's', lt: 10 }, value: '#aa0000' };
it.each([
  ['a condition', lowSpread],
  ['a list of conditions', [lowSpread]],
])('does not color a mark by %s on its undefined statistic', (_name, condition) => {
  const spec = {
    mark: 'bar',
    data: uneven,
    transform: [
      {
        aggregate: [
          { op: 'count', field: 'v', as: 'n' },
          { op: 'sampleVariance', field: 'v', as: 's' },
        ],
        groupby: ['k'],
      },
    ],
    encoding: {
      x: { field: 'k', type: 'nominal' },
      y: { field: 'n', type: 'quantitative' },
      color: { condition, value: '#0000aa' },
    },
  };
  const fills = compileChart(spec, options).marks.flatMap((mark) =>
    mark.type === 'rect' ? [[mark.data?.k, mark.fill]] : [],
  );
  expect(Object.fromEntries(fills)).toEqual({
    A: '#0000aa',
    B: '#0000aa',
    C: '#0000aa',
    D: '#aa0000',
  });
});

it.each([
  ['is the bar', { ...measured, aggregate: 'sampleVariance' }],
  ['was joined earlier', { field: 's', type: 'quantitative', aggregate: 'mean' }],
])('gives a histogram bin no share when its undefined statistic %s', (_case, y) => {
  const spec = {
    mark: { type: 'histogram', normalize: true },
    data: [
      { g: 'pair', a: 1, v: 0 },
      { g: 'pair', a: 2, v: 10 },
      { g: 'single', a: 7, v: 3 },
    ],
    transform: [{ joinaggregate: [{ op: 'sampleVariance', field: 'v', as: 's' }], groupby: ['g'] }],
    encoding: {
      x: { field: 'a', type: 'quantitative', bin: { step: 5, extent: [0, 10] } },
      y,
    },
  };
  expect(bars(spec).map((row) => [row.bin_a, row.__proportion])).toEqual([[0, 1]]);
});

describe('a missing value where a chart reads numbers outside its scales', () => {
  // The same rows with and without the missing ones must agree on everything drawn from numbers.
  const days = [50, 60.5, 72].map((v, i) => ({ date: `2024-01-0${i + 3}`, v }));
  const gaps = [1, 2].map((day) => ({ date: `2024-01-0${day}`, v: null }));

  it('leaves the compact class key alone', () => {
    const key = (data: unknown[]) => {
      const { bounds: _bounds, ...legend } = compileChart(
        {
          mark: 'calendar',
          data,
          encoding: { x: { field: 'date', type: 'temporal' }, color: measured },
        },
        options,
      ).legend;
      return legend;
    };
    expect(key([...gaps, ...days])).toEqual(key(days));
  });

  it('leaves the sparkline trend color alone', () => {
    const stroke = (data: unknown[]) =>
      compileChart(
        {
          mark: 'line',
          display: 'sparkline',
          data,
          encoding: { x: { field: 'date', type: 'temporal' }, y: measured },
        },
        { width: 200, height: 60 },
      ).marks.flatMap((mark) => (mark.type === 'line' ? [mark.stroke] : []));
    const falling = [98, 50, 18].map((v, i) => ({ date: `2024-01-0${i + 3}`, v }));
    expect(stroke([...gaps, ...falling])).toEqual(stroke(falling));
  });

  it('draws sized text at the default size', () => {
    const data = [
      { k: 'A', n: null },
      { k: 'B', n: 7 },
      { k: 'C', n: 10 },
    ];
    const sizes = compileChart(
      {
        mark: 'text',
        data,
        encoding: {
          x: { field: 'k', type: 'nominal' },
          text: { field: 'k', type: 'nominal' },
          size: { field: 'n', type: 'quantitative' },
        },
      },
      options,
    ).marks.flatMap((mark) => (mark.type === 'textMark' ? [[mark.text, mark.fontSize]] : []));
    const { A, B } = Object.fromEntries(sizes);
    expect(A).toBe(12);
    expect(B).toBe(11);
  });
});

/** Compare whole layouts, including Maps, with generated column names brought to one spelling. */
function comparable(layout: unknown): unknown {
  const text = JSON.stringify(layout, (_key, value) =>
    value instanceof Map ? [...value.entries()] : value,
  );
  return JSON.parse(
    text.replaceAll('__variancep_', '__variance_').replaceAll('__stdevp_', '__stdev_'),
  );
}

describe('rewriting variance to variancep and stdev to stdevp', () => {
  // Both spellings are written out, so each document is what an author would have on disk.
  it('keeps values, labels and order of an inline chart sorted by an object', () => {
    const before = {
      ...chart('variance', { field: 'v', op: 'stdev', order: 'descending' }),
      transform: [{ filter: { field: 'v', gte: 0 } }],
    };
    const after = {
      ...chart('variancep', { field: 'v', op: 'stdevp', order: 'descending' }),
      transform: [{ filter: { field: 'v', gte: 0 } }],
    };
    expect(order(after)).toEqual(['B', 'A', 'C', 'D']);
    expect(comparable(compileChart(after, options))).toEqual(
      comparable(compileChart(before, options)),
    );
  });

  it('keeps values, labels and order of nested layers', () => {
    const x = { field: 'k', type: 'nominal' };
    const text = { field: 'spread', type: 'quantitative' };
    const before = {
      data: uneven,
      encoding: { x: { ...x, sort: { field: 'v', op: 'variance', order: 'descending' } } },
      layer: [
        { mark: 'bar', encoding: { y: { ...measured, aggregate: 'variance' } } },
        {
          transform: [
            { joinaggregate: [{ op: 'stdev', field: 'v', as: 'spread' }], groupby: ['k'] },
          ],
          layer: [{ mark: 'point', encoding: { y: text } }],
        },
      ],
    };
    const after = {
      data: uneven,
      encoding: { x: { ...x, sort: { field: 'v', op: 'variancep', order: 'descending' } } },
      layer: [
        { mark: 'bar', encoding: { y: { ...measured, aggregate: 'variancep' } } },
        {
          transform: [
            { joinaggregate: [{ op: 'stdevp', field: 'v', as: 'spread' }], groupby: ['k'] },
          ],
          layer: [{ mark: 'point', encoding: { y: text } }],
        },
      ],
    };
    const layout = compileLayer(after, options);
    expect(layout.axes.x?.ticks.map((tick) => tick.label)).toEqual(['B', 'A', 'C', 'D']);
    expect(comparable(layout)).toEqual(comparable(compileLayer(before, options)));
  });
});

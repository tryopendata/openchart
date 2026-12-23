/** Errors for `stack: 'group'` and `'overlay'` where they cannot apply, and for bar offsets. */
import { describe, expect, it } from 'vitest';
import { validateSpec } from '../validate';

type Input = Record<string, unknown>;

const data = [
  { month: '2024-01', name: 'May', series: 'A', value: 4, year: 2023 },
  { month: '2024-02', name: 'May', series: 'B', value: 7, year: 2024 },
];
const category = { field: 'name', type: 'nominal' };
const value = { field: 'value', type: 'quantitative' };
const color = { field: 'series', type: 'nominal' };

const chart = (encoding: Input, mark: unknown = 'bar', rest: Input = {}): Input => ({
  mark,
  data,
  encoding,
  ...rest,
});
const errors = (spec: Input) =>
  validateSpec(spec).errors.map(({ path, message, suggestion }) => ({ path, message, suggestion }));

describe('stack: "group" and "overlay"', () => {
  it.each([
    'group',
    'overlay',
  ])('accepts %s on the value channel of either orientation', (stack) => {
    expect(errors(chart({ x: category, y: { ...value, stack }, color }))).toEqual([]);
    expect(errors(chart({ y: category, x: { ...value, stack }, color }))).toEqual([]);
  });

  it('rejects an unknown arrangement with the supported ones', () => {
    expect(errors(chart({ x: category, y: { ...value, stack: 'dodge' }, color }))).toEqual([
      {
        path: '/encoding/y/stack',
        message: 'Invalid value "dodge" at /encoding/y/stack',
        suggestion: 'Use null, boolean, "zero", "normalize", "center", "group" or "overlay".',
      },
    ]);
  });

  it.each([
    ['area', 'overlay', 'Use stack: null, which draws overlapping areas from one baseline.'],
    [
      'area',
      'group',
      'Use mark: "bar" for side-by-side series, or stack: null for overlapping areas.',
    ],
    ['line', 'group', 'Remove stack. Lines already share one baseline and overlap.'],
    ['point', 'overlay', 'Remove stack, or use mark: "bar" with a color field to overlay series.'],
  ])('names the %s equivalent of %s', (mark, stack, suggestion) => {
    const x = { field: 'month', type: 'temporal' };
    expect(errors(chart({ x, y: { ...value, stack }, color }, mark))).toEqual([
      {
        path: '/encoding/y/stack',
        message: `stack: "${stack}" applies only to bars, not to mark "${mark}".`,
        suggestion,
      },
    ]);
  });

  it('points a misplaced stack at the quantitative channel', () => {
    const moved = (name: string, axis: string) => ({
      message: `stack: "group" belongs on the quantitative channel, not on ${name}.`,
      suggestion: `Move stack: "group" to encoding.${axis}.`,
    });
    const stacked = { ...category, stack: 'group' };
    expect(errors(chart({ x: stacked, y: value, color }))).toEqual([
      { path: '/encoding/x/stack', ...moved('x', 'y') },
    ]);
    expect(errors(chart({ y: stacked, x: value, color }))).toEqual([
      { path: '/encoding/y/stack', ...moved('y', 'x') },
    ]);
    const tooltip = [value, { ...value, stack: 'group' }];
    expect(errors(chart({ x: category, y: value, color, tooltip }))).toEqual([
      { path: '/encoding/tooltip/1/stack', ...moved('tooltip', 'y') },
    ]);
  });

  it('accepts overlay on bins and rejects group', () => {
    const binned = (stack: string) =>
      errors(
        chart({
          x: { field: 'value', type: 'quantitative', bin: true },
          y: { aggregate: 'count', type: 'quantitative', stack },
          color,
        }),
      );
    expect(binned('overlay')).toEqual([]);
    expect(binned('group')).toEqual([
      {
        path: '/encoding/y/stack',
        message: 'Histogram bars span their bins, so series cannot sit side by side inside one.',
        suggestion:
          'Use stack: "overlay" (the default for bins), stack: "zero" to stack the counts, or encoding.facet for one panel per series.',
      },
    ]);
  });

  it.each([
    undefined,
    { value: '#123456' },
    { field: 'value', type: 'quantitative' },
  ])('needs a categorical color, not %j', (color) => {
    const y = { ...value, stack: 'overlay' };
    expect(errors(chart({ x: category, y, ...(color ? { color } : {}) }))).toEqual([
      {
        path: '/encoding/y/stack',
        message: 'stack: "overlay" needs a nominal or ordinal color field that names the series.',
        suggestion:
          'Add encoding.color with the series field, for example color: { field: "series", type: "nominal" }, or remove stack.',
      },
    ]);
  });

  it('reports one error on a mirrored bar', () => {
    const mark = { type: 'bar', mirror: true };
    const paths = (encoding: Input) => errors(chart(encoding, mark)).map(({ path }) => path);
    expect(paths({ y: category, x: { ...value, stack: 'overlay' }, color })).toEqual([
      '/encoding/x/stack',
    ]);
    expect(paths({ y: { ...category, stack: 'overlay' }, x: value, color })).toEqual([
      '/encoding/y/stack',
    ]);
  });

  it('rejects an overlay of floating interval bars at the second endpoint', () => {
    const y = { ...value, stack: 'overlay' };
    expect(errors(chart({ x: category, y, y2: { field: 'year' }, color }))).toMatchObject([
      { path: '/encoding/y2' },
    ]);
  });

  it('rejects an overlay that would play over time and keeps groups playable', () => {
    const spec = (stack: string) =>
      chart({ x: category, y: { ...value, stack }, color, time: { field: 'year' } });
    expect(errors(spec('group'))).toEqual([]);
    expect(errors(spec('overlay'))).toEqual([
      {
        path: '/encoding/y/stack',
        message: 'Overlaid bars cannot play over encoding.time.',
        suggestion:
          'Use stack: "group" to keep the animation, or remove encoding.time and filter the data to one period.',
      },
    ]);
  });

  it('reports a breakpoint or a layer where the author wrote it', () => {
    const x = { field: 'month', type: 'temporal' };
    const encoding = { x, y: { ...value, stack: 'zero' }, color };
    const overrides = { compact: { encoding: { y: { stack: 'group' } } } };
    expect(errors(chart(encoding, 'area', { overrides })).map(({ path }) => path)).toEqual([
      '/overrides/compact/encoding/y/stack',
    ]);
    const shared = { x, y: { ...value, stack: 'overlay' }, color };
    const layered = { data, encoding: shared, layer: [{ mark: 'bar' }, { mark: 'line' }] };
    expect(errors(layered).map(({ path }) => path)).toEqual(['/encoding/y/stack']);
  });
});

describe('xOffset and yOffset', () => {
  const problem = (path: string, name: string, suggestion: string) => ({
    path,
    message: `encoding.${name} is not supported. Bars sit side by side with stack: "group".`,
    suggestion,
  });
  const slot = ' Each color gets its own slot.';

  it('translates a Vega-Lite grouped bar into the channels it wrote', () => {
    const y = { field: 'value', aggregate: 'sum', axis: { title: 'Total' } };
    const spec = chart({
      x: { field: 'name' },
      y,
      xOffset: { field: 'series' },
      color: { field: 'series' },
    });
    expect(errors(spec)).toEqual([
      problem(
        '/encoding/xOffset',
        'xOffset',
        `Remove xOffset and use "y": {"field":"value","aggregate":"sum","axis":{"title":"Total"},"stack":"group"}.${slot}`,
      ),
    ]);
  });

  it('adds or replaces the color that names the slots', () => {
    const horizontal = { y: category, x: value, yOffset: { field: 'series' } };
    const x = '"x": {"field":"value","type":"quantitative","stack":"group"}';
    const series = '"color": {"field":"series","type":"nominal"}';
    expect(errors(chart(horizontal))).toEqual([
      problem('/encoding/yOffset', 'yOffset', `Remove yOffset and use ${x}, ${series}.${slot}`),
    ]);
    expect(errors(chart({ ...horizontal, color: category }))).toEqual([
      problem(
        '/encoding/yOffset',
        'yOffset',
        `Remove yOffset and use ${x}, ${series}. Each color gets its own slot, so this replaces the "name" color.`,
      ),
    ]);
  });

  it('makes a numeric series ordinal so it can form slots', () => {
    const encoding = {
      x: category,
      y: value,
      xOffset: { field: 'year' },
      color: { field: 'year' },
    };
    expect(errors(chart(encoding))).toEqual([
      problem(
        '/encoding/xOffset',
        'xOffset',
        `Remove xOffset and use "y": {"field":"value","type":"quantitative","stack":"group"}, "color": {"field":"year","type":"ordinal"}.${slot}`,
      ),
    ]);
  });

  it.each([
    [
      'bar',
      { x: category, y: value, xOffset: { value: 4 } },
      'Remove xOffset. Bars are centered in their category, and stack: "group" spaces series evenly.',
    ],
    [
      'point',
      { x: category, y: value, xOffset: { field: 'series' } },
      'Remove xOffset. Only bars sit side by side, with mark: "bar" and stack: "group" on the quantitative channel.',
    ],
    [
      'histogram',
      { x: value, xOffset: { field: 'series' } },
      'Remove xOffset. Histogram series overlap in each bin; use stack: "zero" on y to stack them or encoding.facet to separate them.',
    ],
  ])('explains an offset of a %s that has no grouped form', (mark, encoding, suggestion) => {
    expect(errors(chart(encoding, mark))).toEqual([
      problem('/encoding/xOffset', 'xOffset', suggestion),
    ]);
  });

  it('reports an offset once where a layer or a breakpoint wrote it', () => {
    const y = '"y": {"field":"value","type":"quantitative","stack":"group"}';
    const layer = [
      { mark: 'bar', encoding: { y: value } },
      { mark: 'bar', encoding: { y: value } },
    ];
    const encoding = { x: category, color, xOffset: { field: 'series' } };
    expect(errors({ data, encoding, layer })).toEqual([
      problem(
        '/encoding/xOffset',
        'xOffset',
        `Remove xOffset. In /layer/0/encoding use ${y}. In /layer/1/encoding use ${y}.${slot}`,
      ),
    ]);
    const overrides = { compact: { encoding: { xOffset: { field: 'series' } } } };
    expect(errors(chart({ x: category, y: value, color }, 'bar', { overrides }))).toEqual([
      problem(
        '/overrides/compact/encoding/xOffset',
        'xOffset',
        `Remove xOffset and set stack: "group" on the quantitative channel of this override.${slot}`,
      ),
    ]);
  });
});

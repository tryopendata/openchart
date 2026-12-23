/** Pasting a bar arrangement suggestion gives a valid chart with the arrangement it names. */
import type { ChartSpec, LayerSpec, RectMark } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';
import { validateSpec } from '../validate';

type Input = Record<string, unknown>;

const rows = [
  { c: 'a', s: 'A', v: 4, yr: 2023 },
  { c: 'a', s: 'B', v: 7, yr: 2024 },
  { c: 'b', s: 'A', v: 5, yr: 2023 },
  { c: 'b', s: 'B', v: 3, yr: 2024 },
];
const x = { field: 'c', type: 'nominal' };
const y = { field: 'v', type: 'quantitative' };
const color = { field: 's', type: 'nominal' };

const at = (spec: Input, pointer: string) =>
  pointer
    .split('/')
    .slice(1)
    .reduce((node, key) => {
      node[key] ??= {};
      return node[key] as Input;
    }, spec);

/** Read `"name": {...}` pairs, stopping at the first text that is not one. */
function readChannels(text: string): Input {
  const channels: Input = {};
  let rest = text;
  for (let pair = /^(?:, )?"(\w+)": /.exec(rest); pair; pair = /^(?:, )?"(\w+)": /.exec(rest)) {
    rest = rest.slice(pair[0].length);
    let end = rest.indexOf('}') + 1;
    while (rest.slice(0, end).split('{').length !== rest.slice(0, end).split('}').length)
      end = rest.indexOf('}', end) + 1;
    channels[pair[1]] = JSON.parse(rest.slice(0, end));
    rest = rest.slice(end);
  }
  return channels;
}

/** Follow the only error's suggestion: remove the field it points at and paste the channels. */
function paste(spec: Input): { suggestion: string; fixed: Input } {
  const { errors } = validateSpec(spec);
  expect(errors).toHaveLength(1);
  const [{ path, suggestion = '' }] = errors;
  const fixed = structuredClone(spec);
  const cut = path.lastIndexOf('/');
  delete at(fixed, path.slice(0, cut))[path.slice(cut + 1)];
  const uses = [...suggestion.matchAll(/(?: In (\S+)\/encoding| and) use /g)];
  for (const use of uses) {
    const node = use[1] ? `${use[1]}/encoding` : path.slice(0, cut);
    Object.assign(at(fixed, node), readChannels(suggestion.slice(use.index + use[0].length)));
  }
  expect(validateSpec(fixed).errors).toEqual([]);
  return { suggestion, fixed };
}

/** The bars of category "a": how many places they take, and whether they share a baseline. */
function arrangement(spec: Input) {
  const size = { width: 640, height: 400 };
  const { marks } = spec.layer
    ? compileLayer(spec as unknown as LayerSpec, size)
    : compileChart(spec as unknown as ChartSpec, size);
  const bars = marks.filter((m): m is RectMark => m.type === 'rect' && m.data.c === 'a');
  const across = bars.map((bar) => (bar.orient === 'horizontal' ? bar.y : bar.x));
  const base = bars.map((bar) => (bar.orient === 'horizontal' ? bar.x : bar.y + bar.height));
  const distinct = (places: number[]) => new Set(places.map((place) => place.toFixed(3))).size;
  return { bars: bars.length, places: distinct(across), baselines: distinct(base) };
}
const GROUPED = { bars: 2, places: 2, baselines: 1 };
const OVERLAID = { bars: 2, places: 1, baselines: 1 };

describe('xOffset and yOffset suggestions', () => {
  const ordinal = '"color": {"field":"yr","type":"ordinal"}';
  const byYear = { x: { field: 'c' }, y: { field: 'v' }, xOffset: { field: 'yr' } };
  it.each<[string, Input]>([
    ['no color', {}],
    ['a color without the unit', { color: { field: 'd', type: 'ordinal' } }],
  ])("keeps the offset's time unit with %s", (_name, extra) => {
    const dated = rows.map((row) => ({ ...row, d: `${row.yr}-03-0${row.v}` }));
    const xOffset = { field: 'd', timeUnit: 'year' };
    const { suggestion, fixed } = paste({
      mark: 'bar',
      data: dated,
      encoding: { x, y, xOffset, ...extra },
    });
    expect(suggestion).toContain('"timeUnit":"year"');
    expect(arrangement(fixed)).toEqual(GROUPED);
    const { entries } = compileChart(fixed as unknown as ChartSpec, { width: 640, height: 400 })
      .legend as { entries: { label: string }[] };
    expect(entries.map(({ label }) => label)).toEqual(['2023', '2024']);
  });

  it.each<[string, Input]>([
    ['an array of rows', { data: rows }],
    ['wrapped rows', { data: { values: rows } }],
    [
      'a calculated field',
      {
        data: rows.map(({ yr, ...row }) => ({ ...row, since: yr - 2000 })),
        transform: [{ calculate: { op: '+', field: 'since', value: 2000 }, as: 'yr' }],
      },
    ],
  ])('make a numeric series ordinal from %s', (_, source) => {
    for (const encoding of [byYear, { ...byYear, color: { field: 'yr' } }]) {
      const { suggestion, fixed } = paste({ mark: 'bar', ...source, encoding });
      expect(suggestion).toBe(
        `Remove xOffset and use "y": {"field":"v","stack":"group"}, ${ordinal}. Each color gets its own slot.`,
      );
      expect(arrangement(fixed)).toEqual(GROUPED);
    }
  });

  it.each<[string, Input]>([
    ['wrapped rows', { data: { values: rows } }],
    [
      'a folded field',
      {
        data: [
          { c: 'a', A: 4, B: 7 },
          { c: 'b', A: 5, B: 3 },
        ],
        transform: [{ fold: ['A', 'B'], as: ['s', 'v'] }],
      },
    ],
  ])('keep an untyped color whose names come from %s', (_, source) => {
    const encoding = { x: { field: 'c' }, y: { field: 'v' }, xOffset: { field: 's' } };
    const spec = { mark: 'bar', ...source, encoding: { ...encoding, color: { field: 's' } } };
    const { suggestion, fixed } = paste(spec);
    expect(suggestion).toBe(
      'Remove xOffset and use "y": {"field":"v","stack":"group"}. Each color gets its own slot.',
    );
    expect(arrangement(fixed)).toEqual(GROUPED);
  });

  it('name a type when the rows do not show one', () => {
    const spec = { mark: 'bar', encoding: { ...byYear, color: { field: 'yr' } } };
    const found = validateSpec(spec).errors.find(({ path }) => path === '/encoding/xOffset');
    expect(found?.suggestion).toContain(ordinal);
  });

  it.each([
    ['bar first', [{ mark: 'bar' }, { mark: 'text' }], 0],
    ['bar last', [{ mark: 'text' }, { mark: 'bar' }], 1],
  ])('set the group on the bar of a shared encoding, %s', (_, layer, index) => {
    const encoding = { x, y, color, xOffset: { field: 's' }, text: { field: 'v' } };
    const { suggestion, fixed } = paste({ data: rows, encoding, layer });
    expect(suggestion).toBe(
      `Remove xOffset. In /layer/${index}/encoding use "y": {"field":"v","type":"quantitative","stack":"group"}. Each color gets its own slot.`,
    );
    expect(arrangement(fixed)).toEqual(GROUPED);
  });

  it('set the group on the bar when only its offset is its own', () => {
    const { suggestion, fixed } = paste({
      data: rows,
      encoding: { x: y, y: x, color, text: { field: 'v' } },
      layer: [{ mark: 'text' }, { mark: 'bar', encoding: { yOffset: { field: 's' } } }],
    });
    expect(suggestion).toBe(
      'Remove yOffset. In /layer/1/encoding use "x": {"field":"v","type":"quantitative","stack":"group"}. Each color gets its own slot.',
    );
    expect(arrangement(fixed)).toEqual(GROUPED);
  });

  it.each([
    ['no color', {}],
    ['a numeric color', { color: { field: 'yr' } }],
    ['another color', { color: { field: 'c' } }],
  ])('group a nested bar that shares %s', (_, shared) => {
    const { fixed } = paste({
      data: { values: rows },
      encoding: { x, y, ...shared, xOffset: { field: 'yr' }, text: { field: 'v' } },
      layer: [{ mark: 'text' }, { layer: [{ mark: 'bar' }] }],
    });
    expect(arrangement(fixed)).toEqual(GROUPED);
  });

  it('only remove the offset where no bar draws with it', () => {
    const layer = [{ mark: 'point' }, { mark: 'text' }];
    const encoding = { x, y, color, xOffset: { field: 's' }, text: { field: 'v' } };
    expect(paste({ data: rows, encoding, layer }).suggestion).toBe(
      'Remove xOffset. Only bars sit side by side, with mark: "bar" and stack: "group" on the quantitative channel.',
    );
  });

  it('explain the bar before the other marks when neither can group', () => {
    const encoding = { x, y, color, xOffset: { value: 4 }, text: { field: 'v' } };
    expect(
      paste({ data: rows, encoding, layer: [{ mark: 'text' }, { mark: 'bar' }] }).suggestion,
    ).toBe(
      'Remove xOffset. Bars are centered in their category, and stack: "group" spaces series evenly.',
    );
  });

  const follow =
    ' Each color gets its own slot. Slots follow the order in which series first appear in the data, so ';
  it.each([
    [{ sort: ['B', 'A'] }, `${follow}put the rows in the order "B", "A".`],
    [{ scale: { domain: ['B', 'A'] } }, `${follow}put the rows in the order "B", "A".`],
    [{ sort: 'descending' }, `${follow}sort the rows to keep this order.`],
    [{ sort: null }, ' Each color gets its own slot.'],
  ])('carry the order of %j over to the rows', (order, note) => {
    const encoding = { x, y, color, xOffset: { field: 's', ...order } };
    const { suggestion, fixed } = paste({ mark: 'bar', data: rows, encoding });
    expect(suggestion).toBe(
      `Remove xOffset and use "y": {"field":"v","type":"quantitative","stack":"group"}.${note}`,
    );
    const slots = (data: Input[]) =>
      compileChart({ ...fixed, data } as unknown as ChartSpec, { width: 640, height: 400 })
        .marks.filter((m): m is RectMark => m.type === 'rect' && m.data.c === 'a')
        .sort((a, b) => a.x - b.x)
        .map((bar) => bar.seriesKey);
    expect(slots(rows)).toEqual(['A', 'B']);
    expect(slots([...rows].reverse())).toEqual(['B', 'A']);
  });
});

describe('shared stack suggestions', () => {
  it.each([
    ['overlay', [{ mark: 'bar' }, { mark: 'text' }], 0, OVERLAID],
    ['group', [{ mark: 'point' }, { layer: [{ mark: 'bar' }] }], '1/layer/0', GROUPED],
  ])('move %s to the bar', (stack, layer, index, drawn) => {
    const encoding = { x, y: { ...y, stack }, color, text: { field: 'v' } };
    const { suggestion, fixed } = paste({ data: rows, encoding, layer });
    expect(suggestion).toBe(
      `Remove stack here. In /layer/${index}/encoding use "y": {"field":"v","type":"quantitative","stack":"${stack}"}.`,
    );
    expect(arrangement(fixed)).toEqual(drawn);
  });

  it('only remove a stack the bars replace', () => {
    const encoding = { x, y: { ...y, stack: 'overlay' }, color, text: { field: 'v' } };
    const own = { mark: 'bar', encoding: { y: { ...y, stack: 'group' } } };
    const { suggestion, fixed } = paste({ data: rows, encoding, layer: [own, { mark: 'text' }] });
    expect(suggestion).toBe(
      'Remove stack, or use mark: "bar" with a color field to overlay series.',
    );
    expect(arrangement(fixed)).toEqual(GROUPED);
  });
});

/** The compact chart format: what a request may offer, and what its output turns into. */
import type { ChartSpec, DataRow, VizInput } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';
import type { ValidationError } from '../../compiler/types';
import { type GenerationRequest, openAIFormat, prepareChartGeneration } from '../index';

const request: GenerationRequest = {
  fields: [
    { name: 'region', type: 'nominal' },
    { name: 'store', type: 'nominal' },
    { name: 'open', type: 'nominal' },
    { name: 'month', type: 'temporal' },
    { name: 'revenue', type: 'quantitative' },
  ],
  marks: ['bar', 'line'],
};
const rows: DataRow[] = [
  { region: 'West', store: 'A', open: true, month: '2024-01-01', revenue: 40 },
  { region: 'West', store: 'B', open: false, month: '2024-02-01', revenue: 20 },
  { region: 'East', store: 'A', open: true, month: '2024-01-01', revenue: 30 },
  { region: 'East', store: 'B', open: true, month: '2024-02-01', revenue: 50 },
];

function prepare(input: GenerationRequest = request) {
  const generation = prepareChartGeneration(input);
  if (!generation.ok) throw new Error(JSON.stringify(generation.errors));
  return generation.value;
}

const value = { role: 'value', field: 'revenue', aggregate: 'sum', axis: 'default' };
const bar = {
  mark: 'bar',
  title: '',
  x: { role: 'category', field: 'region', axis: 'default' },
  y: { ...value, stack: 'unset' },
  color: { split: 'none' },
  filter: [] as Record<string, unknown>[],
};
const byStore = { split: 'series', field: 'store', legend: 'default' };

function decodeSpec(chart: object): ChartSpec {
  const result = prepare().decode({ chart }, rows);
  if (!result.ok || result.value.kind !== 'chart') throw new Error(JSON.stringify(result));
  return result.value.spec;
}

const located = (result: { ok: boolean; errors?: ValidationError[] }) =>
  result.errors?.map(({ path, message }) => [path, message]);

/** The bars as drawn: category, series and pixel box. */
const boxes = (spec: ChartSpec) =>
  compileChart(spec, { width: 640, height: 400 }).marks.flatMap((mark) =>
    mark.type === 'rect' ? [[mark.data.region, mark.data.store, mark.x, mark.y, mark.height]] : [],
  );

describe('decoding a model response', () => {
  it('builds the spec around the host rows', () => {
    expect(decodeSpec({ ...bar, title: 'Revenue by region', color: byStore })).toEqual({
      mark: 'bar',
      data: { values: rows },
      encoding: {
        x: { field: 'region', type: 'nominal' },
        y: { field: 'revenue', type: 'quantitative', aggregate: 'sum' },
        color: { field: 'store', type: 'nominal' },
      },
      chrome: { title: 'Revenue by region' },
    });
  });

  it('keeps an unset stack and a null stack apart in the drawing', () => {
    const unset = decodeSpec({ ...bar, color: byStore });
    const none = decodeSpec({ ...bar, y: { ...bar.y, stack: 'null' }, color: byStore });
    expect('stack' in (unset.encoding.y as object)).toBe(false);
    expect(none.encoding.y).toMatchObject({ stack: null });
    const xs = (spec: ChartSpec) => boxes(spec).map(([, , x]) => x);
    expect(new Set(xs(unset)).size).toBe(2);
    expect(new Set(xs(none)).size).toBe(4);
  });

  it('turns off only the guides the response hides', () => {
    const spec = decodeSpec({
      ...bar,
      y: { ...bar.y, axis: 'hidden' },
      color: { ...byStore, legend: 'hidden' },
    });
    expect(spec.encoding).toEqual({
      x: { field: 'region', type: 'nominal' },
      y: { field: 'revenue', type: 'quantitative', aggregate: 'sum', axis: false },
      color: { field: 'store', type: 'nominal', legend: null },
    });
    const layout = compileChart(spec, { width: 640, height: 400 });
    expect([layout.axes.x?.ticks.map(({ label }) => label), layout.axes.y]).toEqual([
      ['West', 'East'],
      undefined,
    ]);
    expect('entries' in layout.legend ? layout.legend.entries : []).toEqual([]);
  });

  it('rebuilds a nested filter in the order it was listed', () => {
    const spec = decodeSpec({
      ...bar,
      filter: [
        { op: 'or', id: 'a', parent: 'root' },
        { op: 'equal', field: 'open', value: true, parent: 'root' },
        { op: 'not', id: 'b', parent: 'a' },
        { op: 'gte', field: 'revenue', value: 40, parent: 'a' },
        { op: 'oneOf', field: 'store', values: ['A'], parent: 'b' },
      ],
    });
    expect(spec.transform).toEqual([
      {
        filter: {
          or: [{ not: { field: 'store', oneOf: ['A'] } }, { field: 'revenue', gte: 40 }],
        },
      },
      { filter: { field: 'open', equal: true } },
    ]);
    expect(compileChart(spec, { width: 640, height: 400 }).a11y.dataTableFallback).toEqual([
      ['region', 'Sum of revenue'],
      ['West', 40],
      ['East', 50],
    ]);
  });

  it('accepts an enum value whose capitalization changed', () => {
    const spec = decodeSpec({ ...bar, mark: 'Bar', x: { ...bar.x, field: 'Region' } });
    expect([spec.mark, spec.encoding.x]).toEqual(['bar', { field: 'region', type: 'nominal' }]);
  });

  it('passes on why the model declined', () => {
    const chart = { mark: 'unsupported', reason: 'A second axis is needed.' };
    expect(prepare().decode({ chart }, rows)).toEqual({
      ok: true,
      value: { kind: 'unsupported', reason: 'A second axis is needed.' },
    });
  });

  it.each([
    ['response text', '{"chart":{}}', '', 'Expected object, found string.'],
    ['a null chart', { chart: null }, '/chart', 'Expected object, found null.'],
    ['rows', { chart: bar, data: rows }, '/data', '"data" is not part of the compact schema here.'],
    [
      'an unknown mark',
      { chart: { ...bar, mark: 'area' } },
      '/chart/mark',
      '"area" is not one of the allowed values.',
    ],
    [
      'an invented field',
      { chart: { ...bar, y: { ...bar.y, field: 'profit' } } },
      '/chart/y/field',
      '"profit" is not one of the allowed values.',
    ],
    [
      'the sum of a text field',
      { chart: { ...bar, y: { ...bar.y, field: 'store' } } },
      '/chart/y/field',
      '"store" is not one of the allowed values.',
    ],
    ['a missing choice', { chart: { ...bar, y: value } }, '/chart/y/stack', '"stack" is missing.'],
    [
      'a stack on a line',
      { chart: { ...bar, mark: 'line' } },
      '/chart/y/stack',
      '"stack" is not part of the compact schema here.',
    ],
    [
      'text compared with a number',
      {
        chart: { ...bar, filter: [{ op: 'equal', field: 'store', value: 3, parent: 'root' }] },
      },
      '/chart/filter/0/value',
      'Expected string or boolean, found number.',
    ],
  ])('rejects %s where it is', (_name, output, path, message) => {
    expect(located(prepare().decode(output, rows))).toEqual([[path, message]]);
  });

  it.each([
    [
      'a parent that comes later',
      [
        { op: 'valid', field: 'store', valid: true, parent: 'a' },
        { op: 'and', id: 'a', parent: 'root' },
        { op: 'valid', field: 'store', valid: true, parent: 'a' },
      ],
      [['/chart/filter/0/parent', 'No group with id "a" is listed before this condition.']],
    ],
    [
      'an empty group',
      [{ op: 'or', id: 'a', parent: 'root' }],
      [['/chart/filter/0', 'Group "a" is "or" with 0 conditions.']],
    ],
    [
      'a not with two conditions',
      [
        { op: 'not', id: 'a', parent: 'root' },
        { op: 'lt', field: 'revenue', value: 1, parent: 'a' },
        { op: 'gt', field: 'revenue', value: 9, parent: 'a' },
      ],
      [['/chart/filter/0', 'Group "a" is "not" with 2 conditions.']],
    ],
    [
      'a repeated id and the reserved one',
      [
        { op: 'and', id: 'a', parent: 'root' },
        { op: 'valid', field: 'store', valid: true, parent: 'a' },
        { op: 'or', id: 'a', parent: 'root' },
        { op: 'or', id: 'root', parent: 'root' },
      ],
      [
        ['/chart/filter/2/id', 'Group id "a" is used twice.'],
        ['/chart/filter/3/id', 'Group id "root" is reserved.'],
      ],
    ],
  ])('rejects a filter with %s', (_name, filter, expected) => {
    expect(located(prepare().decode({ chart: { ...bar, filter } }, rows))).toEqual(expected);
  });

  it('reads 32 nested groups and rejects the 33rd', () => {
    const nested = (depth: number) => [
      ...Array.from({ length: depth }, (_, index) => ({
        op: 'and',
        id: `g${index}`,
        parent: index === 0 ? 'root' : `g${index - 1}`,
      })),
      { op: 'gte', field: 'revenue', value: 40, parent: `g${depth - 1}` },
    ];
    const decode = (depth: number) =>
      prepare().decode({ chart: { ...bar, filter: nested(depth) } }, rows);
    expect(decode(32).ok).toBe(true);
    const tooDeep = [['/chart/filter/32', 'This group is nested more than 32 deep.']];
    expect(located(decode(33))).toEqual(tooDeep);
    expect(located(decode(5000))).toEqual(tooDeep);
  });

  it('leaves the final say to validateSpec, with paths into the chart', () => {
    const chart = {
      ...bar,
      x: { ...bar.x },
      y: { role: 'category', field: 'store', axis: 'hidden' },
    };
    expect(located(prepare().decode({ chart }, rows))).toEqual([
      ['/encoding', 'A bar needs one quantitative value and one category or date.'],
    ]);
  });
});

describe('writing a chart in the compact format', () => {
  const x = { field: 'region', type: 'nominal' };
  const y = { field: 'revenue', type: 'quantitative', aggregate: 'sum' };
  const spec = { mark: 'bar', data: { values: rows }, encoding: { x, y } };
  const color = { field: 'store', type: 'nominal' };
  const filtered = (filter: unknown) => ({ ...spec, transform: [{ filter }] });

  it.each<[string, object]>([
    ['an omitted stack', { ...spec, encoding: { x, y, color } }],
    ['a null stack', { ...spec, encoding: { x, y: { ...y, stack: null }, color } }],
    ['grouped bars', { ...spec, encoding: { x, y: { ...y, stack: 'group' }, color } }],
    [
      'hidden guides',
      {
        ...spec,
        encoding: { x: { ...x, axis: false }, y, color: { ...color, legend: null } },
      },
    ],
    ['a count', { ...spec, encoding: { x, y: { aggregate: 'count', type: 'quantitative' } } }],
    [
      'a distinct count',
      { ...spec, encoding: { x, y: { ...y, field: 'store', aggregate: 'distinct' } } },
    ],
    [
      'an unaggregated line with a title',
      {
        mark: 'line',
        data: { values: rows },
        encoding: {
          x: { field: 'month', type: 'temporal' },
          y: { field: 'revenue', type: 'quantitative' },
          color: { field: 'region', type: 'nominal' },
        },
        chrome: { title: 'Monthly revenue' },
      },
    ],
    [
      'every filter test, nested three deep',
      {
        ...spec,
        transform: [
          { filter: { field: 'revenue', range: [10, 60] } },
          {
            filter: {
              and: [
                { or: [{ field: 'store', equal: 'A' }, { not: { field: 'open', equal: false } }] },
                { field: 'revenue', oneOf: [20, 30, 50] },
                { field: 'revenue', equal: 30 },
                { field: 'revenue', lt: 90 },
                { field: 'region', valid: true },
              ],
            },
          },
        ],
      },
    ],
  ])('reads %s back unchanged', (_name, chart) => {
    const generation = prepare();
    const encoded = generation.encode(chart as VizInput);
    if (!encoded.ok) throw new Error(JSON.stringify(encoded.errors));
    expect(JSON.stringify(encoded.value)).not.toContain('2024-01-01');
    // Through JSON, as a prompt example or a response would travel.
    const output = JSON.parse(JSON.stringify(encoded.value));
    expect(generation.decode(output, rows)).toEqual({
      ok: true,
      value: { kind: 'chart', spec: chart },
    });
  });

  it('writes 32 nested groups and rejects the 33rd, also in a filter that contains itself', () => {
    let filter: object = { field: 'revenue', gte: 40 };
    for (let depth = 0; depth < 32; depth++) filter = { not: filter };
    const generation = prepare();
    const encoded = generation.encode(filtered(filter) as unknown as VizInput);
    expect(encoded.ok && generation.decode(encoded.value, rows)).toEqual({
      ok: true,
      value: { kind: 'chart', spec: filtered(filter) },
    });
    const tooDeep = (path: string) => [[path, 'This group is nested more than 32 deep.']];
    expect(located(generation.encode(filtered({ not: filter }) as unknown as VizInput))).toEqual(
      tooDeep(`/transform/0/filter${'/not'.repeat(32)}`),
    );
    const cyclic: { and: object[] } = { and: [] };
    cyclic.and.push(cyclic, cyclic);
    expect(located(generation.encode(filtered(cyclic) as unknown as VizInput))).toEqual(
      tooDeep(`/transform/0/filter${'/and/0'.repeat(32)}`),
    );
  });

  it('reads the other spellings of a stack and a hidden axis back in one form', () => {
    const generation = prepare();
    const read = (channel: object) => {
      const encoded = generation.encode({ ...spec, encoding: { x, y: channel } } as VizInput);
      const decoded = encoded.ok && generation.decode(encoded.value, rows);
      return (
        decoded !== false &&
        decoded.ok &&
        decoded.value.kind === 'chart' &&
        decoded.value.spec.encoding.y
      );
    };
    expect(read({ ...y, stack: false })).toEqual({ ...y, stack: null });
    expect(read({ ...y, stack: true })).toEqual({ ...y, stack: 'zero' });
    expect(read({ ...y, axis: null })).toEqual({ ...y, axis: false });
  });

  it.each<[string, object, string, string]>([
    [
      'a layer',
      { data: rows, layer: [spec, { ...spec, mark: 'line' }] },
      '/layer',
      'The compact format holds one chart with one mark, not a layer.',
    ],
    [
      'a table',
      { type: 'table', data: rows },
      '',
      'The compact format holds one chart with one mark.',
    ],
    [
      'a mark outside the request',
      { ...spec, mark: 'arc' },
      '/mark',
      'Mark "arc" is not in the generation request.',
    ],
    [
      'mark options',
      { ...spec, mark: { type: 'bar', cornerRadius: 4 } },
      '/mark/cornerRadius',
      'The compact format cannot hold "cornerRadius" here.',
    ],
    [
      'a facet',
      { ...spec, encoding: { x, y, row: color } },
      '/encoding/row',
      'The compact format cannot hold "row" here.',
    ],
    [
      'an axis with settings',
      { ...spec, encoding: { x, y: { ...y, axis: { format: '$,.0f' } } } },
      '/encoding/y/axis',
      'The compact format can only show or hide this guide.',
    ],
    [
      'a field outside the request',
      { ...spec, encoding: { x, y: { ...y, field: 'profit' } } },
      '/encoding/y/field',
      'Field "profit" is not in the generation request.',
    ],
    [
      'a field typed differently',
      { ...spec, encoding: { x: { ...x, type: 'ordinal' }, y } },
      '/encoding/x/type',
      'This channel has type "ordinal"; the compact format reads it back as "nominal".',
    ],
    [
      'a color scale of numbers',
      { ...spec, encoding: { x, y, color: { field: 'revenue', type: 'quantitative' } } },
      '/encoding/color/field',
      'The compact format cannot color by quantitative field "revenue".',
    ],
    [
      'the maximum of a date',
      { ...spec, encoding: { x: { field: 'month', type: 'temporal', aggregate: 'max' }, y } },
      '/encoding/x/aggregate',
      'The compact format cannot take the "max" of temporal field "month".',
    ],
    [
      'a null aggregate',
      { ...spec, encoding: { x, y: { ...y, aggregate: null } } },
      '/encoding/y/aggregate',
      'Unknown aggregate null.',
    ],
    [
      'the word none as an aggregate',
      { ...spec, encoding: { x, y: { ...y, aggregate: 'none' } } },
      '/encoding/y/aggregate',
      'Unknown aggregate "none".',
    ],
    ['a null transform', { ...spec, transform: null }, '/transform', 'transform must be a list.'],
    [
      'a stack on the category axis',
      { ...spec, encoding: { x: { ...x, stack: null }, y } },
      '/encoding/x/stack',
      'Only the measured axis takes stack in the compact format.',
    ],
    [
      'the word unset as a stack',
      { ...spec, encoding: { x, y: { ...y, stack: 'unset' } } },
      '/encoding/y/stack',
      'Unknown stack "unset".',
    ],
    [
      'an empty title',
      { ...spec, chrome: { title: '' } },
      '/chrome/title',
      'The compact format cannot hold the title "".',
    ],
    [
      'a transform other than a filter',
      { ...spec, transform: [{ bin: true, field: 'revenue', as: 'b' }] },
      '/transform/0',
      'The compact format holds filter steps only.',
    ],
    [
      'two tests in one predicate',
      filtered({ not: { field: 'revenue', gt: 1, lt: 9 } }),
      '/transform/0/filter/not',
      'This predicate tests "revenue" 2 ways; the compact format holds one test per condition.',
    ],
    [
      'a relative date',
      filtered({ or: [{ field: 'month', gte: { anchor: 'max', offset: -1, unit: 'month' } }] }),
      '/transform/0/filter/or/0/gte',
      'The compact format cannot hold this gte test on temporal field "month".',
    ],
  ])('names %s instead of dropping it', (_name, chart, path, message) => {
    expect(located(prepare().encode(chart as VizInput))).toEqual([[path, message]]);
  });
});

describe('preparing a request', () => {
  it('offers only the branches its fields can fill', () => {
    const { schema } = prepare({
      fields: [{ name: 'revenue', type: 'quantitative' }],
      marks: ['line'],
    });
    const roles = schema.$defs?.linePosition.anyOf?.map(({ properties }) => properties?.role.enum);
    expect(roles).toEqual([['value'], ['count'], ['distinct']]);
    expect(Object.keys(schema.$defs ?? {})).toEqual([
      'number',
      'any',
      'guide',
      'parent',
      'color',
      'condition',
      'linePosition',
    ]);
    expect(schema.$defs?.color.properties?.split.enum).toEqual(['none']);
  });

  it('keeps the schema and the decoder on the request as it was', () => {
    const live = structuredClone(request);
    const generation = prepare(live);
    live.fields[0].name = 'renamed';
    expect(generation.decode({ chart: bar }, rows)).toMatchObject({
      value: { spec: { encoding: { x: { field: 'region', type: 'nominal' } } } },
    });
  });

  it('decodes the same way after the host edits the schema it was given', () => {
    const generation = prepare();
    const format = openAIFormat(generation.schema);
    if (!format.ok) throw new Error(JSON.stringify(format.errors));
    format.value.schema.$defs?.number.enum?.push('profit');
    const invented = { ...bar, y: { ...bar.y, field: 'profit' } };
    expect(located(generation.decode({ chart: invented }, rows))).toEqual([
      ['/chart/y/field', '"profit" is not one of the allowed values.'],
    ]);
  });

  it.each<[string, object, string, string]>([
    [
      'a composition',
      { ...request, layer: true },
      '/layer',
      'The compact schema has no "layer" option.',
    ],
    [
      'a mark without a projection',
      { ...request, marks: ['bar', 'arc'] },
      '/marks/1',
      'The compact schema cannot describe "arc".',
    ],
    [
      'a repeated mark',
      { ...request, marks: ['bar', 'bar'] },
      '/marks/1',
      'Mark "bar" is listed twice.',
    ],
    ['no marks', { ...request, marks: [] }, '/marks', 'A compact schema needs at least one mark.'],
    [
      'no fields',
      { ...request, fields: [] },
      '/fields',
      'A compact schema needs at least one field.',
    ],
    [
      'an unnamed field',
      { ...request, fields: [{ name: '', type: 'nominal' }] },
      '/fields/0',
      'A field needs a non-empty name.',
    ],
    [
      'a blank field name',
      { ...request, fields: [{ name: ' \t', type: 'nominal' }] },
      '/fields/0',
      'A field needs a non-empty name.',
    ],
    [
      'a field named __proto__',
      { ...request, fields: [{ name: '__proto__', type: 'quantitative' }] },
      '/fields/0/name',
      'A field cannot be named "__proto__", because JavaScript objects reserve that key.',
    ],
    [
      'an unknown field type',
      { ...request, fields: [{ name: 'a', type: 'number' }] },
      '/fields/0/type',
      'Field "a" has type "number".',
    ],
    [
      'sample values on a field',
      { ...request, fields: [{ name: 'a', type: 'nominal', values: ['x'] }] },
      '/fields/0/values',
      'The compact schema has no "values" option.',
    ],
    [
      'a column listed twice',
      {
        ...request,
        fields: [
          { name: 'a', type: 'nominal' },
          { name: 'a', type: 'ordinal' },
        ],
      },
      '/fields/1/name',
      'Field "a" is listed twice.',
    ],
  ])('rejects %s', (_name, input, path, message) => {
    expect(located(prepareChartGeneration(input as GenerationRequest))).toEqual([[path, message]]);
  });
});

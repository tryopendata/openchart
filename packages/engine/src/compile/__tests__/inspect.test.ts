/** `inspectSpec` traces every resolved property of a document back to where it was written. */
import { describe, expect, it } from 'vitest';
import { compile, inspectSpec, validateSpec } from '../../index';
import type { InspectedChart, InspectedNode, InspectOptions } from '../inspect-types';
import { DOCUMENTS, nestedLayers } from './inspect.test-support';

const rows = [
  { team: 'North', sales: 120 },
  { team: 'South', sales: 80 },
];
const x = { field: 'team', type: 'nominal' };
const y = { field: 'sales', type: 'quantitative' };
const bar = { mark: 'bar', data: rows, encoding: { x, y } };

function root(document: unknown, options?: InspectOptions): InspectedNode {
  const result = inspectSpec(document, options);
  expect(result.errors).toEqual([]);
  return result.root as InspectedNode;
}

function chart(document: unknown, options?: InspectOptions) {
  const node = root(document, options);
  expect(node.kind).toBe('chart');
  return node as InspectedChart;
}

function authored(pointer: string) {
  return { pointer };
}

/** A derived origin. Several inputs are listed, and the first is also the pointer. */
function derived(pointer: string, ...rest: string[]) {
  return { pointer, derived: true, ...(rest.length && { inputs: [pointer, ...rest] }) };
}

describe('inspected layers', () => {
  it('keeps nested leaves in authored order with the source of each inherited value', () => {
    const yChannel = {
      definition: { field: 'double', type: 'quantitative' },
      origins: {
        '/field': authored('/layer/0/encoding/y/field'),
        '/type': authored('/layer/0/encoding/y/type'),
      },
    };
    const xChannel = {
      definition: { field: 'day', type: 'temporal' },
      origins: {
        '/field': authored('/encoding/x/field'),
        '/type': authored('/encoding/x/type'),
      },
    };
    const calculate = {
      definition: { calculate: { op: '*', field: 'sales', value: 2 }, as: 'double' },
      pointer: '/layer/0/transform/0',
    };
    const data = { pointer: '/data/values', count: 4 };
    expect(root(nestedLayers())).toStrictEqual({
      kind: 'layer',
      pointer: '',
      children: [
        {
          kind: 'layer',
          pointer: '/layer/0',
          children: [
            {
              kind: 'chart',
              pointer: '/layer/0/layer/0',
              data,
              mark: {
                authored: 'line',
                definition: { type: 'line' },
                origins: { '/type': authored('/layer/0/layer/0/mark') },
              },
              channels: { x: xChannel, y: yChannel },
              fields: [
                { field: 'day', pointer: '/data/values' },
                { field: 'double', ...derived('/layer/0/transform/0') },
              ],
              transforms: [calculate],
              overrides: [],
            },
            {
              kind: 'chart',
              pointer: '/layer/0/layer/1',
              data,
              mark: {
                authored: 'point',
                definition: { type: 'point', size: 4 },
                origins: {
                  '/type': authored('/layer/0/layer/1/mark/type'),
                  '/size': authored('/layer/0/layer/1/mark/size'),
                },
              },
              channels: {
                x: xChannel,
                y: yChannel,
                color: {
                  definition: { field: 'team', type: 'nominal' },
                  origins: {
                    '/field': authored('/layer/0/layer/1/encoding/color/field'),
                    '/type': derived('/layer/0/layer/1/encoding/color/field'),
                  },
                },
              },
              fields: [
                { field: 'day', pointer: '/data/values' },
                { field: 'double', ...derived('/layer/0/transform/0') },
                { field: 'team', pointer: '/data/values' },
              ],
              transforms: [
                calculate,
                {
                  definition: { filter: { field: 'sales', gt: 90 } },
                  pointer: '/layer/0/layer/1/transform/0',
                },
              ],
              overrides: [],
            },
          ],
        },
      ],
    });
  });

  it('counts the rows of the nearest layer that has data', () => {
    const own = [{ team: 'East', sales: 5 }];
    const node = root({
      data: rows,
      encoding: { x, y },
      layer: [{ mark: 'bar' }, { data: { values: own }, layer: [{ mark: 'point' }] }],
    });
    const [first, group] = (node as { children: InspectedNode[] }).children;
    expect((first as InspectedChart).data).toEqual({ pointer: '/data', count: 2 });
    expect((group as { children: InspectedChart[] }).children[0].data).toEqual({
      pointer: '/layer/1/data/values',
      count: 1,
    });
  });
});

describe('derived values', () => {
  it('points a fieldless count at its aggregate', () => {
    const { channels, fields, transforms } = chart({
      ...bar,
      encoding: { x, y: { aggregate: 'count' } },
    });
    expect(channels.y).toEqual({
      definition: { field: '__count', type: 'quantitative', title: 'Count' },
      origins: {
        '/field': derived('/encoding/y/aggregate'),
        '/type': derived('/encoding/y/aggregate'),
        '/title': derived('/encoding/y/aggregate'),
      },
    });
    expect(fields).toEqual([
      { field: 'team', pointer: '/data' },
      { field: '__count', ...derived('/encoding/y/aggregate') },
    ]);
    expect(transforms).toEqual([
      {
        definition: {
          aggregate: [{ op: 'count', field: '__count', as: '__count' }],
          groupby: ['team'],
        },
        ...derived('/encoding/y/aggregate'),
      },
    ]);
  });

  it('points both edges of a bin and its step at the bin', () => {
    const { channels, transforms } = chart({
      ...bar,
      encoding: { x: { ...y, bin: true, title: 'Sales' }, y: { aggregate: 'count' } },
    });
    const bin = derived('/encoding/x/bin', '/encoding/x/field');
    expect(channels.x?.origins).toEqual({
      '/field': bin,
      '/type': authored('/encoding/x/type'),
      '/title': authored('/encoding/x/title'),
    });
    expect(channels.x2).toEqual({
      definition: { field: 'bin_sales_end', type: 'quantitative' },
      origins: { '/field': bin, '/type': bin },
    });
    expect(transforms[0]).toMatchObject(bin);
  });

  it('points a measure title at the axis title it repeats', () => {
    const { channels } = chart({
      ...bar,
      encoding: { x, y: { aggregate: 'sum', field: 'sales', axis: { title: 'Total' } } },
    });
    expect(channels.y?.definition.title).toBe('Total');
    expect(channels.y?.origins['/title']).toEqual(authored('/encoding/y/axis/title'));
  });

  it('reads the tooltip list entry by entry', () => {
    const { channels } = chart({
      ...bar,
      mark: 'point',
      encoding: { x: y, y, tooltip: [{ field: 'team' }, { field: 'sales', format: ',' }] },
    });
    expect(channels.tooltip?.origins).toEqual({
      '/0/field': authored('/encoding/tooltip/0/field'),
      '/0/type': derived('/encoding/tooltip/0/field'),
      '/1/field': authored('/encoding/tooltip/1/field'),
      '/1/format': authored('/encoding/tooltip/1/format'),
      '/1/type': derived('/encoding/tooltip/1/field'),
    });
  });

  it('traces rewritten options to the spelling the author used', () => {
    const { channels, mark } = chart(DOCUMENTS['constants, schemes and a legend orient']);
    expect(channels.color?.origins).toMatchObject({
      '/scale/range': derived('/encoding/color/scale/scheme'),
      '/legend/position': derived('/encoding/color/legend/orient'),
    });
    expect(channels.y?.origins['/axis']).toEqual(derived('/encoding/y/axis'));
    expect(Object.keys(channels)).toEqual(['x', 'y', 'color']);
    expect(mark).toEqual({
      authored: 'point',
      definition: { type: 'point', size: Math.sqrt(80 / Math.PI), opacity: 0.5 },
      origins: {
        '/type': authored('/mark'),
        '/size': derived('/encoding/size/value'),
        '/opacity': authored('/encoding/opacity/value'),
      },
    });
  });

  it('keeps the authored mark beside the mark that draws', () => {
    const { mark, channels } = chart({ ...bar, mark: 'histogram', encoding: { x: y } });
    expect(mark).toEqual({
      authored: 'histogram',
      definition: { type: 'bar' },
      origins: { '/type': derived('/mark') },
    });
    expect(channels.y?.origins['/field']).toEqual(derived('/mark'));
  });

  it('traces an arc value that layout reads as y to theta', () => {
    const { channels } = chart(DOCUMENTS['theta alias']);
    expect(channels.y?.origins['/field']).toEqual(authored('/encoding/theta/field'));
  });

  it.each([
    'arc',
    'waffle',
    'parliament',
  ])('traces the y of an %s to its theta when a layer also supplies y', (mark) => {
    const node = root({
      data: rows,
      encoding: { y, color: x },
      layer: [{ mark, encoding: { theta: { ...y, title: 'Seats' } } }],
    });
    const [leaf] = (node as { children: InspectedChart[] }).children;
    const origins = {
      '/field': authored('/layer/0/encoding/theta/field'),
      '/type': authored('/layer/0/encoding/theta/type'),
      '/title': authored('/layer/0/encoding/theta/title'),
    };
    expect(leaf.channels.y).toEqual({ definition: { ...y, title: 'Seats' }, origins });
    expect(leaf.channels.theta?.origins).toEqual(origins);
  });

  it('traces an inferred type on an arc to theta, and ignores theta on other marks', () => {
    const document = (mark: string) => ({
      data: rows,
      encoding: { y, color: x },
      layer: [{ mark, encoding: { x, theta: { field: 'sales' } } }],
    });
    const origins = (mark: string) => {
      const [leaf] = (root(document(mark)) as { children: InspectedChart[] }).children;
      return leaf.channels.y?.origins;
    };
    expect(origins('arc')).toEqual({
      '/field': authored('/layer/0/encoding/theta/field'),
      '/type': derived('/layer/0/encoding/theta/field'),
    });
    expect(origins('bar')).toEqual({
      '/field': authored('/encoding/y/field'),
      '/type': authored('/encoding/y/type'),
    });
  });

  it('lists the bin or aggregate and the patched field behind each generated value', () => {
    const document = DOCUMENTS['a patched field under a bin and an aggregate'];
    const { channels, fields, transforms } = chart(document, { breakpoint: 'compact' });
    const bin = derived('/encoding/x/bin', '/overrides/compact/encoding/x/field');
    const sum = derived('/encoding/y/aggregate', '/overrides/compact/encoding/y/field');
    expect(channels.x?.origins).toEqual({ '/field': bin, '/type': bin, '/title': bin });
    expect(channels.x2?.origins).toEqual({ '/field': bin, '/type': bin });
    expect(channels.y?.origins).toEqual({ '/field': sum, '/type': sum, '/title': sum });
    expect(fields).toEqual([
      { field: 'bin_size', ...bin },
      { field: '__sum_sales', ...sum },
      { field: 'bin_size_end', ...bin },
    ]);
    expect(transforms.map(({ definition: _, ...origin }) => origin)).toEqual([bin, sum]);
  });

  it('lists both measures of a shared aggregate step and gives each column its own', () => {
    const { fields, transforms } = chart({
      data: [{ sales: 1, cost: 2, team: 'North' }],
      mark: 'point',
      encoding: {
        x: { aggregate: 'sum', field: 'sales' },
        y: { aggregate: 'mean', field: 'cost' },
        color: x,
      },
    });
    const own = (channel: string) => [
      `/encoding/${channel}/aggregate`,
      `/encoding/${channel}/field`,
    ];
    expect(transforms).toEqual([
      {
        definition: expect.objectContaining({ groupby: ['team'] }),
        pointer: '/encoding/x/aggregate',
        derived: true,
        inputs: [...own('x'), ...own('y')],
      },
    ]);
    expect(fields.map(({ pointer, inputs }) => [pointer, inputs])).toEqual([
      ['/encoding/x/aggregate', own('x')],
      ['/encoding/y/aggregate', own('y')],
      ['/data', undefined],
    ]);
  });

  it.each([
    ['authored', { y: { aggregate: 'count' } }, '/encoding/y/aggregate'],
    ['left to the mark', {}, '/mark'],
  ])('splits a normalized histogram between its %s count and mark.normalize', (_, own, count) => {
    const { channels, transforms } = chart({
      data: rows,
      mark: { type: 'histogram', normalize: true },
      // A tooltip that reads the count first doesn't own the step.
      encoding: { tooltip: { aggregate: 'count' }, x: y, ...own },
    });
    const share = '/mark/normalize';
    const value = own.y ? derived(share, count) : derived(share);
    expect(channels.y?.origins).toEqual({
      '/field': value,
      '/type': value,
      '/title': value,
      '/axis/format': derived(share),
    });
    expect(
      transforms.map(({ definition, ...origin }) => [Object.keys(definition)[0], origin]),
    ).toEqual([
      ['bin', derived('/mark', '/encoding/x/field')],
      ['aggregate', derived(count)],
      ['joinaggregate', derived(share)],
      ['calculate', derived(share)],
    ]);
  });

  it('traces a histogram step to the bin the author sets, not to the mark', () => {
    const { transforms } = chart({
      ...bar,
      mark: 'histogram',
      encoding: { x: { ...y, bin: { maxbins: 4 } } },
    });
    expect(transforms.map(({ definition: _, ...origin }) => origin)).toEqual([
      derived('/encoding/x/bin', '/encoding/x/field'),
      derived('/mark'),
    ]);
  });

  it('gives a density mark the y properties it generates', () => {
    const { channels, fields, transforms } = chart({
      data: rows,
      mark: 'density',
      // The estimate replaces an authored y field.
      encoding: { x: y, y: { field: 'sales', axis: { title: 'Share' } } },
    });
    const estimate = derived('/mark', '/encoding/x/field');
    expect(channels.y).toEqual({
      definition: {
        title: 'Density',
        axis: { title: 'Share' },
        field: 'density',
        type: 'quantitative',
        stack: null,
      },
      origins: {
        '/title': derived('/mark'),
        '/axis/title': authored('/encoding/y/axis/title'),
        '/field': derived('/mark'),
        '/type': derived('/mark'),
        '/stack': derived('/mark'),
      },
    });
    expect(channels.x?.origins).toEqual({
      '/field': estimate,
      '/type': authored('/encoding/x/type'),
      '/title': estimate,
    });
    expect(fields).toEqual([
      { field: 'value', ...estimate },
      { field: 'density', ...derived('/mark') },
    ]);
    expect(transforms).toEqual([{ definition: expect.anything(), ...estimate }]);
  });

  it.each([
    ['one condition', (condition: object) => condition],
    ['a list of conditions', (condition: object) => [condition]],
  ])('lists the columns read by %s, with the transform that writes them', (_, wrap) => {
    const test = { and: [{ field: 'double', gt: 100 }, { not: { field: 'team', equal: 'East' } }] };
    const { fields } = chart({
      data: rows.map((row) => ({ ...row, region: 'West' })),
      mark: 'point',
      transform: [{ calculate: { op: '*', field: 'sales', value: 2 }, as: 'double' }],
      encoding: {
        color: { condition: wrap({ test, field: 'region', type: 'nominal' }), value: '#999' },
        x: y,
        y,
      },
    });
    expect(fields).toEqual([
      { field: 'region', pointer: '/data' },
      { field: 'double', ...derived('/transform/0') },
      { field: 'team', pointer: '/data' },
      { field: 'sales', pointer: '/data' },
    ]);
  });

  it('follows a column through transforms that rewrite it, not ones that keep it', () => {
    const { fields } = chart({
      ...bar,
      transform: [
        { calculate: { op: '*', field: 'sales', value: 2 }, as: 'sales' },
        { filter: { field: 'sales', gt: 0 } },
        { aggregate: [{ op: 'sum', field: 'sales', as: 'total' }], groupby: ['team', 'sales'] },
      ],
      encoding: { x, y, tooltip: { field: 'total' } },
    });
    expect(fields).toEqual([
      { field: 'team', pointer: '/data' },
      { field: 'sales', ...derived('/transform/0') },
      { field: 'total', ...derived('/transform/2') },
    ]);
  });

  it('keeps field names that need pointer escapes or clash with object keys as written', () => {
    const field = 'sales/net~2024';
    const data = [JSON.parse(`{"__proto__": "North", "${field}": 3}`)];
    const { fields, channels } = chart({
      mark: 'bar',
      data,
      encoding: {
        x: { field: '__proto__', type: 'nominal' },
        y: { field, type: 'quantitative' },
      },
    });
    expect(fields).toEqual([
      { field: '__proto__', pointer: '/data' },
      { field, pointer: '/data' },
    ]);
    expect(channels.y?.definition).toEqual({ field, type: 'quantitative' });
  });
});

describe('inspected breakpoints', () => {
  const document = DOCUMENTS['breakpoint patches'];

  it('lists each patch and picks none without a size', () => {
    const { breakpoint, channels, overrides } = chart(document);
    expect(breakpoint).toBeUndefined();
    expect(channels.y?.definition).toEqual({
      field: 'cost',
      type: 'quantitative',
      axis: { grid: false, title: 'Cost' },
    });
    const compact = (document.overrides as { compact: object }).compact;
    const medium = (document.overrides as { medium: object }).medium;
    expect(overrides).toEqual([
      {
        breakpoint: 'compact',
        pointer: '/overrides/compact',
        patch: compact,
        pointers: [
          '/overrides/compact/chrome/title',
          '/overrides/compact/encoding/y/field',
          '/overrides/compact/encoding/y/axis/grid',
          '/overrides/compact/encoding/y/axis/tickCount',
          '/overrides/compact/encoding/size/sizeUnit',
          '/overrides/compact/encoding/size/scale/range',
        ],
      },
      {
        breakpoint: 'medium',
        pointer: '/overrides/medium',
        patch: medium,
        pointers: ['/overrides/medium/encoding/x/field', '/overrides/medium/encoding/x/scale/zero'],
      },
    ]);
    expect(overrides?.[0].patch).not.toBe(compact);
  });

  it.each([
    { width: 360 },
    { breakpoint: 'compact' },
  ] as const)('merges one patch over the base for %o', (options) => {
    const node = chart(document, options);
    expect(node.breakpoint).toBe('compact');
    expect(node).not.toHaveProperty('overrides');
    expect(node.channels.y).toEqual({
      definition: {
        field: 'size',
        type: 'quantitative',
        axis: { grid: true, title: 'Cost', tickCount: 3 },
      },
      origins: {
        '/field': authored('/overrides/compact/encoding/y/field'),
        '/type': derived('/overrides/compact/encoding/y/field'),
        '/axis/grid': authored('/overrides/compact/encoding/y/axis/grid'),
        '/axis/title': authored('/encoding/y/axis/title'),
        '/axis/tickCount': authored('/overrides/compact/encoding/y/axis/tickCount'),
      },
    });
    expect(node.channels.size?.origins['/scale/range']).toEqual(
      derived('/overrides/compact/encoding/size/scale/range'),
    );
  });

  it.each([
    { width: 900 },
    { breakpoint: 'full' },
  ] as const)('lets an authored width decide over %o', (options) => {
    const node = root(DOCUMENTS['a fixed width leaf in a layer'], options);
    const [line, point] = (node as { children: InspectedChart[] }).children;
    expect([line.breakpoint, point.breakpoint]).toEqual(['full', 'compact']);
    expect(point.channels.y?.origins['/axis/title']).toEqual(
      authored('/layer/1/overrides/compact/encoding/y/axis/title'),
    );
  });

  it.each([
    [
      { width: Number.NaN },
      '/options/width',
      'The width must be a positive number of pixels. Got NaN.',
    ],
    [{ breakpoint: 'phone' }, '/options/breakpoint', 'Unknown breakpoint "phone".'],
    [
      { width: 360, breakpoint: 'compact' },
      '/options/breakpoint',
      'inspectSpec takes a width or a breakpoint, not both.',
    ],
  ])('rejects the options %o', (options, path, message) => {
    const result = inspectSpec(bar, options as InspectOptions);
    expect(result).toMatchObject({ valid: false, root: null });
    expect(result.errors.map((error) => [error.path, error.message])).toEqual([[path, message]]);
  });
});

describe('inspection options', () => {
  it.each([
    [null, 'null'],
    [360, '360'],
    ['compact', '"compact"'],
    [[360], 'an array'],
  ])('must be an object, not %o', (options, got) => {
    expect(inspectSpec(bar, options as unknown as InspectOptions)).toEqual({
      valid: false,
      errors: [
        {
          code: 'INVALID_TYPE',
          path: '/options',
          message: `The options must be an object. Got ${got}.`,
          suggestion: 'Pass { width: 360 } or { breakpoint: "compact" }, or omit the argument.',
        },
      ],
      root: null,
    });
  });
});

describe('inspection results', () => {
  it.each(
    Object.entries(DOCUMENTS),
  )('are plain JSON that leaves the input alone: %s', (_, input) => {
    const before = structuredClone(input);
    const result = inspectSpec(input, { width: 360 });
    expect(input).toEqual(before);
    expect(JSON.parse(JSON.stringify(result))).toStrictEqual(result);
  });

  it('share no object with the document', () => {
    const input = structuredClone(DOCUMENTS['breakpoint patches']);
    const before = structuredClone(input);
    const { channels, overrides } = chart(input);
    (channels.size?.definition as { scale: { range: number[] } }).scale.range.push(99);
    Object.assign(overrides?.[0].patch.chrome ?? {}, { title: 'Changed' });
    expect(input).toEqual(before);
  });

  it('grow with the number of layers and never with the rows', () => {
    const document = (count: number) => ({
      ...nestedLayers(),
      data: Array.from({ length: count }, (_, i) => ({
        day: `2024-01-${String((i % 28) + 1).padStart(2, '0')}`,
        sales: i,
        team: 'North',
      })),
    });
    const size = (count: number) => JSON.stringify(inspectSpec(document(count))).length;
    // Only the digits of the two row counts differ.
    expect(size(20_000) - size(20)).toBe(2 * 3);
  });

  it('leave compile().spec as the first leaf', () => {
    const { spec, warnings } = compile(nestedLayers());
    expect(spec).toMatchObject({ markType: 'line', encoding: { y: { field: 'double' } } });
    expect(warnings).toContain(
      'Layer inspection returns only the first mark. Use compileChart to render the whole figure.',
    );
  });
});

describe('documents that cannot be inspected', () => {
  const cyclicLayer: { layer: unknown[] } = { layer: [] };
  cyclicLayer.layer.push(cyclicLayer);
  const cyclicMark: Record<string, unknown> = { type: 'bar' };
  cyclicMark.fill = cyclicMark;
  const cyclicTransform: Record<string, unknown> = {};
  cyclicTransform.filter = { not: cyclicTransform };

  it.each([
    ['nothing', undefined],
    ['an array', [bar]],
    ['an empty object', {}],
    ['a chart with no encoding', { mark: 'bar', data: rows }],
    ['a missing column', { ...bar, encoding: { x, y: { ...y, field: 'missing' } } }],
    ['an empty layer', { data: rows, layer: [] }],
    ['a null child', { data: rows, layer: [null] }],
    ['a race inside a layer', { data: rows, layer: [{ type: 'race' }] }],
    ['a layer that contains itself', cyclicLayer],
    ['a mark that contains itself', { ...bar, mark: cyclicMark }],
    ['a transform that contains itself', { ...bar, transform: [cyclicTransform] }],
  ])('return the errors validateSpec reports for %s', (_, input) => {
    const { errors } = validateSpec(input);
    expect(errors).not.toEqual([]);
    expect(inspectSpec(input)).toEqual({ valid: false, errors, root: null });
  });

  it('names the inherited author of a broken field', () => {
    const { errors } = inspectSpec({
      data: rows,
      encoding: { x, y: { field: 'missing' } },
      layer: [{ layer: [{ mark: 'bar' }] }],
    });
    expect(errors.map((error) => [error.code, error.path])).toEqual([
      ['DATA_FIELD_MISSING', '/encoding/y/field'],
    ]);
  });

  it('return an error for an input that throws while it is read', () => {
    const input = {
      get mark(): never {
        throw new Error('revoked');
      },
    };
    expect(inspectSpec(input)).toEqual({
      valid: false,
      errors: [
        {
          code: 'INVALID_VALUE',
          path: '',
          message: 'The document could not be inspected: revoked',
          suggestion: 'Pass a plain JSON document without getters or proxies.',
        },
      ],
      root: null,
    });
  });

  it.each([
    ['an object without a prototype', Object.create(null)],
    [
      'an object whose toString throws',
      {
        toString() {
          throw new Error('no text');
        },
      },
    ],
    ['an error with a symbol message', Object.assign(new Error(), { message: Symbol('hidden') })],
  ])('return a fixed reason when the input throws %s', (_, thrown) => {
    const input = {
      get mark(): never {
        throw thrown;
      },
    };
    const { valid, errors } = inspectSpec(input);
    expect(valid).toBe(false);
    expect(errors.map((error) => error.message)).toEqual([
      'The document could not be inspected: reading it threw a value that has no text form',
    ]);
  });

  it.each([
    'table',
    'graph',
    'sankey',
    'tilemap',
    'map',
    'barlist',
    'race',
  ])('include a %s, which has no layers', (type) => {
    expect(inspectSpec({ type, data: rows })).toEqual({
      valid: false,
      errors: [
        {
          code: 'INVALID_VALUE',
          path: '/type',
          message: `inspectSpec reads charts and layers. A ${type} document has no layers or inherited channels to resolve.`,
          suggestion: 'Read its fields where they are written, and check it with validateSpec.',
        },
      ],
      root: null,
    });
  });
});

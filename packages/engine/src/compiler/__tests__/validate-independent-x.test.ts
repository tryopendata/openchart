/** What `resolve.scale.x: "independent"` refuses in a layer, and where each error points. */
import { describe, expect, it } from 'vitest';
import { validateSpec } from '../validate';

const q = (field: string, extra: object = {}) => ({ field, type: 'quantitative', ...extra });
const oriented = (field: string, orient: string) => q(field, { axis: { orient } });
const data = [
  { speed: 4, price: 200, score: 1, region: 'North' },
  { speed: 7, price: 400, score: 3, region: 'South' },
];
const speed = { mark: 'point', encoding: { x: q('speed') } };
const price = { mark: 'point', encoding: { x: q('price') } };
const layered = (extra: object = {}) => ({
  data,
  encoding: { y: q('score') },
  resolve: { scale: { x: 'independent' } },
  layer: [speed, price],
  ...extra,
});
const errors = (extra: object = {}) =>
  validateSpec(layered(extra)).errors.map(({ path, message, suggestion }) => ({
    path,
    message,
    suggestion,
  }));

describe('scale policies with independent x', () => {
  it('accepts two layers, with or without a matching axis policy', () => {
    expect(errors()).toEqual([]);
    const axis = { x: 'independent', y: 'shared' };
    expect(errors({ resolve: { scale: { x: 'independent', y: 'shared' }, axis } })).toEqual([]);
  });

  it('rejects independent x and y together', () => {
    expect(errors({ resolve: { scale: { x: 'independent', y: 'independent' } } })).toEqual([
      {
        path: '/resolve/scale/x',
        message: 'Layered figures cannot have independent x and independent y scales together.',
        suggestion:
          'Use "scale": { "x": "independent" } or "scale": { "y": "independent" }, or draw each layer as its own chart.',
      },
    ]);
  });

  it.each([
    ['one', [speed], 1],
    ['three', [speed, price, price], 3],
    ['three nested', [speed, { layer: [price, price] }], 3],
  ])('requires exactly two leaves, given %s', (_, layer, found) => {
    expect(errors({ layer })).toEqual([
      {
        path: '/resolve/scale/x',
        message: `Independent x requires exactly two flattened leaves. Found ${found}.`,
        suggestion: 'Use shared x or put exactly two marks in this figure.',
      },
    ]);
  });

  it('rejects a contradicting axis policy and a policy inside a nested layer', () => {
    const scale = { x: 'independent' };
    expect(errors({ resolve: { scale, axis: { x: 'shared' } } }).map(({ path }) => path)).toEqual([
      '/resolve/axis/x',
    ]);
    expect(errors({ layer: [speed, { layer: [price], resolve: { scale } }] })).toEqual([
      {
        path: '/layer/1/resolve/scale/x',
        message: 'Nested layers cannot change the figure resolution.',
        suggestion: 'Set shared scales, independent x or independent y on the root layer only.',
      },
    ]);
  });

  it('still requires a compatible shared y', () => {
    const y = { field: 'region', type: 'nominal' };
    const layer = [speed, { ...price, encoding: { ...price.encoding, y } }];
    expect(errors({ layer }).map(({ path, message }) => [path, message])).toEqual([
      ['/layer/1/encoding/y/type', 'Layers require matching y-field types.'],
    ]);
  });

  it('requires an x channel in both layers', () => {
    expect(errors({ layer: [speed, { mark: 'rule' }] })).toEqual([
      {
        path: '/layer/1/encoding',
        message: 'Independent x gives each layer its own x axis, but /layer/1 has no x channel.',
        suggestion: 'Add encoding.x to this layer, or remove resolve.scale.x.',
      },
    ]);
  });
});

describe('axis sides with independent x', () => {
  it('accepts sides that repeat the authored order', () => {
    const layer = [
      { mark: 'point', encoding: { x: oriented('speed', 'bottom') } },
      { mark: 'point', encoding: { x: oriented('price', 'top') } },
    ];
    expect(errors({ layer })).toEqual([]);
  });

  it('rejects each contradicting side where it is written', () => {
    const layer = [
      { mark: 'point', encoding: { x: oriented('speed', 'top') } },
      { ...price, overrides: { compact: { encoding: { x: { axis: { orient: 'bottom' } } } } } },
    ];
    expect(errors({ layer })).toEqual([
      {
        path: '/layer/0/encoding/x/axis/orient',
        message:
          'With independent x, the first layer (/layer/0) draws the bottom axis, so its axis cannot move to the top.',
        suggestion: 'Use "orient": "bottom" or remove it. To swap the axes, swap the two layers.',
      },
      {
        path: '/layer/1/overrides/compact/encoding/x/axis/orient',
        message:
          'With independent x, the second layer (/layer/1) draws the top axis, so its axis cannot move to the bottom.',
        suggestion: 'Use "orient": "top" or remove it. To swap the axes, swap the two layers.',
      },
    ]);
  });

  it('points an inherited side at the ancestor that wrote it', () => {
    const encoding = { y: q('score'), x: oriented('speed', 'top') };
    expect(errors({ encoding, layer: [{ mark: 'point' }, price] }).map(({ path }) => path)).toEqual(
      ['/encoding/x/axis/orient'],
    );
  });
});

describe('annotations with independent x', () => {
  const ambiguous = (field: string) =>
    `This annotation's ${field} could belong to either x axis. With independent x, annotations can only use y values.`;

  it('accepts reference lines and ranges on the shared y', () => {
    expect(
      errors({
        annotations: [
          { type: 'refline', y: 2, label: 'Par' },
          { type: 'range', y1: 1, y2: 2 },
        ],
      }),
    ).toEqual([]);
  });

  it('rejects every x coordinate and suggests the y-only annotation when there is one', () => {
    const annotations = [
      { type: 'text', x: 5, y: 2, text: 'Peak' },
      { type: 'refline', x: 5 },
      { type: 'range', x1: 4, x2: 5, y1: 1, y2: 2, label: 'Band' },
      { type: 'range', x1: 4, x2: 5 },
    ];
    expect(errors({ annotations })).toEqual([
      {
        path: '/annotations/0/x',
        message: ambiguous('x'),
        suggestion:
          'Use {"type":"refline","y":2,"label":"Peak"}, or draw each layer as its own chart to annotate x.',
      },
      {
        path: '/annotations/1/x',
        message: ambiguous('x'),
        suggestion: 'Remove it, or draw each layer as its own chart to annotate x.',
      },
      {
        path: '/annotations/2/x1',
        message: ambiguous('x1'),
        suggestion:
          'Use {"type":"range","y1":1,"y2":2,"label":"Band"}, or draw each layer as its own chart to annotate x.',
      },
      {
        path: '/annotations/3/x1',
        message: ambiguous('x1'),
        suggestion: 'Remove it, or draw each layer as its own chart to annotate x.',
      },
    ]);
  });

  it('checks the first layer and its overrides when they supply the annotations', () => {
    const annotations = [{ type: 'refline', x: 5 }];
    const first = { ...speed, annotations, overrides: { compact: { annotations } } };
    expect(errors({ layer: [first, price] }).map(({ path }) => path)).toEqual([
      '/layer/0/annotations/0/x',
      '/layer/0/overrides/compact/annotations/0/x',
    ]);
  });
});

describe('the scale of each independent x', () => {
  const x = (channel: object) => ({ mark: 'point', encoding: { x: channel } });
  const number = (scale: object) => ({ field: 'speed', type: 'quantitative', scale });
  const message = (list: ReturnType<typeof errors>) => list.map((e) => [e.path, e.message]);

  it.each([
    ['one number', number({ domain: [0] })],
    ['three numbers', number({ domain: [0, 5, 9] })],
    ['a date it cannot read', { field: 'day', type: 'temporal', scale: { domain: ['x', 'y'] } }],
  ])('rejects a domain of %s in either layer', (_name, channel) => {
    const data = [{ speed: 4, price: 200, score: 1, day: '2020-01-01' }];
    for (const [index, layer] of [
      [x(channel), price],
      [speed, x(channel)],
    ].entries())
      expect(message(errors({ data, layer }))).toEqual([
        [`/layer/${index}/encoding/x/scale/domain`, 'Invalid domain for this x scale.'],
      ]);
  });

  it('checks the domain a breakpoint sets', () => {
    const overrides = { compact: { encoding: { x: { scale: { domain: [0] } } } } };
    expect(message(errors({ layer: [{ ...speed, overrides }, price] }))).toEqual([
      ['/layer/0/overrides/compact/encoding/x/scale/domain', 'Invalid domain for this x scale.'],
    ]);
  });

  it('rejects a scale type that cannot draw the field', () => {
    expect(message(errors({ layer: [x(number({ type: 'band' })), price] }))).toEqual([
      ['/layer/0/encoding/x/scale/type', 'The band scale cannot draw a quantitative x position.'],
    ]);
  });

  it('accepts two valid domains and scale types that differ', () => {
    const layer = [
      x(number({ domain: [7, 1], type: 'log' })),
      x({ field: 'price', type: 'quantitative', scale: { domain: [0, 900], reverse: true } }),
    ];
    expect(errors({ layer })).toEqual([]);
  });
});

describe('independent x in a faceted layer', () => {
  const encoding = { y: q('score'), facet: { field: 'region', type: 'nominal' } };

  it('separates the panels, whether the layers share an x measure or not', () => {
    expect(errors({ encoding, layer: [speed, speed] })).toEqual([]);
    expect(errors({ encoding })).toEqual([]);
  });
});

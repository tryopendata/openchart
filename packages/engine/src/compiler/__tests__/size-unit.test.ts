/** What `sizeUnit` accepts, and the errors that name a size written in the wrong unit. */
import { describe, expect, it } from 'vitest';
import { validateSpec } from '../validate';

const DATA = [
  { x: 1, y: 2, pop: 10, name: 'a' },
  { x: 2, y: 3, pop: 20, name: 'b' },
];
const XY = {
  x: { field: 'x', type: 'quantitative' },
  y: { field: 'y', type: 'quantitative' },
};
const POP = { field: 'pop', type: 'quantitative' };
const TEST = { field: 'pop', gte: 15 };

const chart = (mark: unknown, size?: object, extra: object = {}) => ({
  mark,
  data: DATA,
  encoding: { ...XY, ...(size ? { size } : {}) },
  ...extra,
});
const errorsOf = (spec: unknown) => validateSpec(spec).errors;
const paths = (spec: unknown) => errorsOf(spec).map(({ path }) => path);
const patched = (size: object, patch: object) =>
  chart('point', size, { overrides: { compact: { encoding: { size: patch } } } });

describe('sizes in a unit', () => {
  it.each([
    ['mark.size', chart({ type: 'point', size: 7853, sizeUnit: 'area' })],
    ['a channel value', chart('point', { value: 7853, sizeUnit: 'area' })],
    [
      'a condition',
      chart('point', { condition: { test: TEST, value: 900 }, value: 80, sizeUnit: 'area' }),
    ],
    [
      'a range from zero',
      chart('point', { ...POP, scale: { range: [0, 7853] }, sizeUnit: 'area' }),
    ],
    ['an explicit radius', chart('point', { value: 6, sizeUnit: 'radius' })],
    ['an override', patched(POP, { scale: { range: [50, 900] }, sizeUnit: 'area' })],
    ['an override that only sets the unit', patched(POP, { sizeUnit: 'area' })],
  ])('accept %s', (_name, spec) => {
    expect(errorsOf(spec)).toEqual([]);
  });

  it.each(['radius', 'area'])('report each constant that is not a positive %s', (sizeUnit) => {
    const condition = [0, -3, Number.POSITIVE_INFINITY, 'big', 9000].map((value) => ({
      test: TEST,
      value,
    }));
    const found = errorsOf(chart('point', { condition, value: 0, sizeUnit }));
    expect(found.map(({ code, path }) => [code, path])).toEqual([
      ['INVALID_VALUE', '/encoding/size/condition/0/value'],
      ['INVALID_VALUE', '/encoding/size/condition/1/value'],
      ['INVALID_VALUE', '/encoding/size/condition/2/value'],
      ['INVALID_TYPE', '/encoding/size/condition/3/value'],
      ['INVALID_VALUE', '/encoding/size/condition/4/value'],
      ['INVALID_VALUE', '/encoding/size/value'],
    ]);
    for (const { suggestion } of found.filter(({ path }) => !path.includes('/4/')))
      expect(suggestion).toContain('113');
    expect(paths(chart({ type: 'point', size: 0, sizeUnit }))).toEqual(['/mark/size']);
    expect(paths(chart({ type: 'point', size: 9000, sizeUnit }))).toEqual(['/mark/size']);
  });

  it('hold a converted area to the same ceiling as a radius', () => {
    const range = { ...POP, scale: { range: [100, 7900] }, sizeUnit: 'area' };
    const [error] = errorsOf(chart('point', range));
    expect(error).toMatchObject({ path: '/encoding/size/scale/range', code: 'INVALID_VALUE' });
    expect(error.suggestion).toContain('7853 or less');
    expect(paths(patched(POP, { scale: { range: [100, 7900] }, sizeUnit: 'area' }))).toEqual([
      '/overrides/compact/encoding/size/scale/range',
    ]);
  });

  it('offer both units for a radius that looks like an area', () => {
    const [error] = errorsOf(chart('point', { value: 130 }));
    expect(error.path).toBe('/encoding/size/value');
    expect(error.suggestion).toContain('write sizeUnit: "area" beside it or use 6');
  });

  it('do not offer area for a number that is too large either way', () => {
    const [error] = errorsOf(chart('point', { value: 20_000 }));
    expect(error.suggestion).not.toContain('sizeUnit');
  });

  it('check an override range in the override unit, not the base unit', () => {
    const base = { ...POP, scale: { range: [100, 900] }, sizeUnit: 'area' };
    expect(paths(patched(base, { scale: { range: [100, 900] } }))).toEqual([
      '/overrides/compact/encoding/size/scale/range',
    ]);
  });
});

describe('a sizeUnit that cannot apply', () => {
  it.each([
    [
      'an unknown unit on a mark',
      chart({ type: 'point', size: 5, sizeUnit: 'px' }),
      '/mark/sizeUnit',
    ],
    [
      'an unknown unit on a channel',
      chart('point', { value: 5, sizeUnit: 'px' }),
      '/encoding/size/sizeUnit',
    ],
    ['a text mark', chart({ type: 'text', size: 12, sizeUnit: 'area' }), '/mark/sizeUnit'],
    ['a bar mark', chart({ type: 'bar', size: 12, sizeUnit: 'radius' }), '/mark/sizeUnit'],
    ['a line channel', chart('line', { value: 5, sizeUnit: 'area' }), '/encoding/size/sizeUnit'],
    [
      'a color channel',
      chart('point', undefined, { encoding: { ...XY, color: { ...POP, sizeUnit: 'area' } } }),
      '/encoding/color/sizeUnit',
    ],
    [
      'a mark with no size of its own',
      chart({ type: 'point', sizeUnit: 'area' }, POP),
      '/mark/sizeUnit',
    ],
    [
      'an override with no number',
      patched({ value: 5 }, { sizeUnit: 'area' }),
      '/overrides/compact/encoding/size/sizeUnit',
    ],
  ])('is an error on %s', (_name, spec, path) => {
    const found = errorsOf(spec);
    expect(found.map((error) => error.path)).toContain(path);
    for (const { suggestion } of found) expect(suggestion).toBeTruthy();
  });

  const measure = (field: string) => ({ field, type: 'quantitative' });
  const map = (layer: object) => ({
    type: 'map',
    geo: { features: { type: 'FeatureCollection', features: [] }, projection: 'identity' },
    data: [],
    encoding: {},
    ...layer,
  });
  const pointLayer = (shape: string, size: object) => ({
    points: {
      data: [{ lon: 5, lat: 5, v: 1 }],
      shape,
      longitude: measure('lon'),
      latitude: measure('lat'),
      size,
    },
  });
  const lineLayer = (size: object) => ({
    lines: {
      data: [{ x: 1, y: 1, x2: 5, y2: 5, v: 1 }],
      longitude: measure('x'),
      latitude: measure('y'),
      longitude2: measure('x2'),
      latitude2: measure('y2'),
      size,
    },
  });

  it.each([
    ['points', (size: object) => pointLayer('circle', size), '/points/size/sizeUnit'],
    ['spikes', (size: object) => pointLayer('spike', size), '/points/size/sizeUnit'],
    ['lines', lineLayer, '/lines/size/sizeUnit'],
  ])('is the only error on map %s', (_name, layer, path) => {
    expect(errorsOf(map(layer(measure('v'))))).toEqual([]);
    expect(paths(map(layer({ ...measure('v'), sizeUnit: 'area' })))).toEqual([path]);
  });
});

describe('layers that share a size scale', () => {
  const layered = (first: object, second: object, extra: object = {}) => ({
    data: DATA,
    encoding: XY,
    layer: [
      { mark: 'point', encoding: { size: { ...POP, ...first } } },
      { mark: 'point', encoding: { size: { ...POP, ...second } }, ...extra },
    ],
  });

  it('accept one interpolation', () => {
    expect(errorsOf(layered({ sizeUnit: 'area' }, { sizeUnit: 'area' }))).toEqual([]);
    expect(errorsOf(layered({}, { sizeUnit: 'radius' }))).toEqual([]);
  });

  it('reject a mix at the later layer', () => {
    expect(paths(layered({}, { sizeUnit: 'area' }))).toEqual(['/layer/1/encoding/size/sizeUnit']);
    expect(paths(layered({ sizeUnit: 'area' }, {}))).toEqual(['/layer/1/encoding/size']);
  });

  it('reject a mix that only a breakpoint creates', () => {
    const extra = { overrides: { compact: { encoding: { size: { sizeUnit: 'area' } } } } };
    expect(paths(layered({}, {}, extra))).toEqual([
      '/layer/1/overrides/compact/encoding/size/sizeUnit',
    ]);
  });

  it('leave constants out of the comparison', () => {
    const spec = layered({}, {});
    const constant = { mark: { type: 'point', size: 80, sizeUnit: 'area' } };
    expect(errorsOf({ ...spec, layer: [spec.layer[0], constant] })).toEqual([]);
  });
});

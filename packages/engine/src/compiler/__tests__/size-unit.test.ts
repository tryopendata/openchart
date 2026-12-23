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
    ['zero on the mark', chart({ type: 'point', size: 0, sizeUnit: 'area' })],
    [
      'zero in a condition and its default',
      chart('point', { condition: { test: TEST, value: 0 }, value: 0, sizeUnit: 'area' }),
    ],
    [
      'an override of a constant that sets a range in its own unit',
      patched({ value: 5 }, { scale: { range: [50, 900] }, sizeUnit: 'area' }),
    ],
    ['an explicit radius', chart('point', { value: 6, sizeUnit: 'radius' })],
    ['an override', patched(POP, { scale: { range: [50, 900] }, sizeUnit: 'area' })],
    ['an override that only sets the unit', patched(POP, { sizeUnit: 'area' })],
  ])('accept %s', (_name, spec) => {
    expect(errorsOf(spec)).toEqual([]);
  });

  it.each(['radius', 'area'])('report each constant that is not a nonnegative %s', (sizeUnit) => {
    const condition = [-1, -3, Number.POSITIVE_INFINITY, 'big', 9000].map((value) => ({
      test: TEST,
      value,
    }));
    const found = errorsOf(chart('point', { condition, value: -2, sizeUnit }));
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
    expect(found[0].message).toContain('must be a nonnegative');
    expect(paths(chart({ type: 'point', size: -1, sizeUnit }))).toEqual(['/mark/size']);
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
    ['a mark with no size anywhere', chart({ type: 'point', sizeUnit: 'area' }), '/mark/sizeUnit'],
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

  const REMOVE = 'Remove it. sizeUnit applies only to the size of point and beeswarm marks.';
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
    const found = errorsOf(map(layer({ ...measure('v'), sizeUnit: 'area' })));
    expect(found.map((error) => error.path)).toEqual([path]);
    expect(found[0].suggestion).toBe(REMOVE);
  });

  it('is removed, not renamed, on a color channel', () => {
    const color = { ...POP, sizeUnit: 'area' };
    const [error] = errorsOf(chart('point', undefined, { encoding: { ...XY, color } }));
    expect(error).toMatchObject({ path: '/encoding/color/sizeUnit', suggestion: REMOVE });
  });
});

describe('layers that share a size scale', () => {
  const RANGE = { scale: { range: [30, 900] }, sizeUnit: 'area' };
  const layer = (size: object, extra: object = {}) => ({
    mark: 'point',
    encoding: { size: { ...POP, ...size } },
    ...extra,
  });
  const layered = (...layers: object[]) => ({ data: DATA, encoding: XY, layer: layers });
  const at = (breakpoint: string, size: object) => ({
    overrides: { [breakpoint]: { encoding: { size } } },
  });

  /** Replace the object the suggestion names with the one it gives, as an author would. */
  const paste = <T extends object>(spec: T, suggestion = ''): T => {
    const [, pointer, json] = suggestion.match(/^Set (\S+) to (\{.*\}), /) ?? [];
    if (!pointer) throw new Error(`Nothing to paste in: ${suggestion}`);
    const copy = structuredClone(spec);
    const keys = pointer.slice(1).split('/');
    const last = keys.pop() as string;
    let holder = copy as Record<string, unknown>;
    for (const key of keys) holder = holder[key] as Record<string, unknown>;
    expect(holder[last]).toBeDefined();
    holder[last] = JSON.parse(json);
    return copy;
  };

  it('accept one interpolation', () => {
    expect(errorsOf(layered(layer(RANGE), layer({ sizeUnit: 'area' })))).toEqual([]);
    expect(errorsOf(layered(layer({}), layer({ sizeUnit: 'radius' })))).toEqual([]);
  });

  it('convert the later layer to area with its own field', () => {
    const later = { ...POP, field: 'y', scale: { range: [3, 20] } };
    const spec = layered(layer(RANGE), layer(later));
    const [error, ...rest] = errorsOf(spec);
    expect(rest).toEqual([]);
    expect(error).toMatchObject({
      path: '/layer/1/encoding/size',
      suggestion:
        'Set /layer/1/encoding/size to {"field":"y","type":"quantitative","scale":{"range":[28.3,1260]},"sizeUnit":"area"}, which interpolates in area like the other layers (area = pi * r^2).',
    });
    expect(errorsOf(paste(spec, error.suggestion))).toEqual([]);
  });

  it('convert the later layer to radii', () => {
    const spec = layered(layer({}), layer(RANGE));
    const [error, ...rest] = errorsOf(spec);
    expect(rest).toEqual([]);
    expect(error).toMatchObject({
      path: '/layer/1/encoding/size/sizeUnit',
      suggestion:
        'Set /layer/1/encoding/size to {"field":"pop","type":"quantitative","scale":{"range":[3.09,16.9]},"sizeUnit":"radius"}, which interpolates in radius like the other layers (r = sqrt(area / pi)).',
    });
    expect(errorsOf(paste(spec, error.suggestion))).toEqual([]);
  });

  it('change the unit alone when the layer has no range', () => {
    const spec = layered(layer({}), layer({ sizeUnit: 'area' }));
    const [error] = errorsOf(spec);
    expect(error.path).toBe('/layer/1/encoding/size/sizeUnit');
    expect(error.suggestion).not.toContain('sqrt');
    expect(errorsOf(paste(spec, error.suggestion))).toEqual([]);
  });

  it('name the override of the earlier layer that switched the unit', () => {
    const spec = layered(layer(RANGE, at('full', { scale: { range: [2, 9] } })), layer(RANGE));
    const [error, ...rest] = errorsOf(spec);
    expect(rest).toEqual([]);
    expect(error).toMatchObject({
      path: '/layer/1/encoding/size/sizeUnit',
      message:
        'Layers share one size scale, and at the full breakpoint this layer interpolates in area while /layer/0/overrides/full/encoding/size switches an earlier one to radius.',
      suggestion:
        'Set /layer/0/overrides/full/encoding/size to {"scale":{"range":[12.6,254]},"sizeUnit":"area"}, which interpolates in area like the other layers (area = pi * r^2).',
    });
    expect(errorsOf(paste(spec, error.suggestion))).toEqual([]);
  });

  it('name each override that switches the unit', () => {
    const patch = { encoding: { size: { scale: { range: [2, 9] } } } };
    const overrides = { full: patch, compact: patch };
    const spec = layered(layer(RANGE, { overrides }), layer(RANGE));
    const found = errorsOf(spec);
    expect(found.map(({ path }) => path)).toEqual([
      '/layer/1/encoding/size/sizeUnit',
      '/layer/1/encoding/size/sizeUnit',
    ]);
    expect(errorsOf(found.reduce((now, e) => paste(now, e.suggestion), spec))).toEqual([]);
  });

  it('reject a mix that an override of the later layer creates', () => {
    const spec = layered(layer({}), layer({}, at('compact', { sizeUnit: 'area' })));
    const [error, ...rest] = errorsOf(spec);
    expect(rest).toEqual([]);
    expect(error.path).toBe('/layer/1/overrides/compact/encoding/size/sizeUnit');
    expect(errorsOf(paste(spec, error.suggestion))).toEqual([]);
  });

  it('repair the base when an override only repeats its unit', () => {
    const first = layer({}, at('full', { scale: { range: [2, 9] } }));
    const spec = layered(first, layer(RANGE));
    const [error, ...rest] = errorsOf(spec);
    expect(rest).toEqual([]);
    expect(error.suggestion).toMatch(/^Set \/layer\/1\/encoding\/size to /);
    expect(errorsOf(paste(spec, error.suggestion))).toEqual([]);
  });

  it('point at the ancestor that owns an inherited channel', () => {
    const inherited = { encoding: { size: { ...POP, ...RANGE } }, layer: [{ mark: 'point' }] };
    const spec = layered(layer({}), inherited);
    const [error, ...rest] = errorsOf(spec);
    expect(rest).toEqual([]);
    expect(error.path).toBe('/layer/1/encoding/size/sizeUnit');
    expect(errorsOf(paste(spec, error.suggestion))).toEqual([]);
  });

  it('infer the type of a size field before comparing', () => {
    const untyped = { mark: 'point', encoding: { size: { field: 'pop', sizeUnit: 'area' } } };
    expect(paths(layered(layer({}), untyped))).toEqual(['/layer/1/encoding/size/sizeUnit']);
  });

  it('compare a layer with a fixed width at the breakpoint of that width', () => {
    const patch = at('compact', { sizeUnit: 'area' });
    expect(errorsOf(layered(layer({}), layer({}, { ...patch, width: 900 })))).toEqual([]);
    expect(paths(layered(layer({}), layer({}, { ...patch, width: 300 })))).toEqual([
      '/layer/1/overrides/compact/encoding/size/sizeUnit',
    ]);
  });

  it('compare an override that turns a constant into a field', () => {
    const constant = { mark: 'point', encoding: { size: { value: 25, sizeUnit: 'area' } } };
    const spec = layered(layer(RANGE), { ...constant, ...at('full', POP) });
    const [error, ...rest] = errorsOf(spec);
    expect(rest).toEqual([]);
    expect(error.path).toBe('/layer/1/overrides/full/encoding/size');
    expect(errorsOf(paste(spec, error.suggestion))).toEqual([]);
  });

  it('leave constants and other marks out of the comparison', () => {
    const constant = { mark: { type: 'point', size: 80, sizeUnit: 'area' } };
    expect(errorsOf(layered(layer({}), constant))).toEqual([]);
    const text = { mark: 'text', encoding: { size: POP, text: { field: 'name' } } };
    expect(errorsOf(layered(text, layer(RANGE)))).toEqual([]);
  });
});

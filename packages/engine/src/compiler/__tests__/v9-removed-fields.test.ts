import { expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';
import { migrateSpecV8 } from '../../migration/v8';
import { validateSpec } from '../validate';

const base = {
  mark: 'point',
  data: [{ x: 1, y: 2 }],
  encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
};
it.each([
  'line',
  'area',
])('migrates %s breakpoint patches without inventing a layer container', (mark) => {
  const source = {
    ...base,
    mark,
    encoding: { ...base.encoding, x: { field: 'x', type: 'ordinal' } },
    overrides: { full: { legend: { show: false } } },
  };
  for (const styling of ['v8', 'v9'] as const) {
    const result = migrateSpecV8(source, { styling });
    expect(validateSpec(result.spec).errors).toEqual([]);
    expect(compileChart(result.spec, { width: 1280, height: 600 }).marks.length).toBeGreaterThan(0);
    expect(migrateSpecV8(result.spec, { styling }).repairs).toEqual([]);
  }
});

it('applies boolean and object endpoint-label breakpoint overrides', () => {
  const source = {
    ...base,
    mark: 'line',
    data: [
      { x: 1, y: 2, s: 'A' },
      { x: 2, y: 3, s: 'A' },
      { x: 1, y: 4, s: 'B' },
      { x: 2, y: 5, s: 'B' },
    ],
    encoding: {
      ...base.encoding,
      x: { field: 'x', type: 'ordinal' },
      color: { field: 's', type: 'nominal' },
    },
    endpointLabels: true,
  };
  expect(
    compileChart(
      { ...source, overrides: { full: { endpointLabels: false } } },
      { width: 1280, height: 600 },
    ).endpointLabels?.entries ?? [],
  ).toEqual([]);
  const withLabel = compileChart(
    { ...source, overrides: { full: { endpointLabels: { content: 'label' } } } },
    { width: 1280, height: 600 },
  );
  expect(withLabel.endpointLabels!.entries.map((entry) => entry.value)).toEqual(['', '']);
});

it('normalizes active breakpoint annotation defaults exactly as root annotations', () => {
  const annotations = [
    { type: 'refline', y: 1.9, label: 'First threshold' },
    { type: 'refline', y: 1.91, label: 'Second threshold' },
  ];
  const root = compileChart({ ...base, annotations }, { width: 1280, height: 600 });
  const overridden = compileChart(
    { ...base, overrides: { full: { annotations } } },
    { width: 1280, height: 600 },
  );
  expect(overridden.annotations.map((a) => a.bounds)).toEqual(
    root.annotations.map((a) => a.bounds),
  );
});
it('rejects retired breakpoint annotations even when another breakpoint is active', () => {
  const spec = {
    ...base,
    overrides: { compact: { annotations: [{ type: 'rule', y: 2 }], animation: 'legacy' } },
  };
  expect(validateSpec(spec).errors.map((error) => error.path)).toContain(
    '/overrides/compact/annotations/0/type',
  );
  expect(() => compileChart(spec, { width: 800, height: 400 })).toThrow(/removed in v9/);
  const migrated = migrateSpecV8(spec);
  expect(migrated.spec.overrides.compact.annotations[0].type).toBe('refline');
  expect(migrated.spec.overrides.compact.animation).toBe(true);
  expect(migrated.repairs.map((repair) => repair.path)).toContain(
    '/overrides/compact/annotations/0/type',
  );
  expect(validateSpec(migrated.spec).errors).toEqual([]);
  for (const width of [390, 800])
    expect(compileChart(migrated.spec, { width, height: 400 }).marks.length).toBeGreaterThan(0);
  expect(migrateSpecV8(migrated.spec).repairs).toEqual([]);
});
it.each([
  { darkMode: 'off' },
  { labels: { offsets: {} } },
  { animation: 'legacy' },
  { mark: { type: 'point', render: 'canvas' } },
  { annotations: [{ type: 'rule', y: 2 }] },
  { annotations: [{ type: 'text', x: 1, y: 2, text: 'Peak', label: 'Peak' }] },
  { theme: { chrome: { title: '#000000' } } },
  ...['radius', 'shape', 'href'].map((key) => ({
    encoding: { ...base.encoding, [key]: { field: 'x' } },
  })),
])('rejects retired forms and accepts their migrated result: %j', (patch) => {
  const spec = { ...base, ...patch };
  expect(validateSpec(spec).valid).toBe(false);
  expect(() => compileChart(spec, { width: 600, height: 400 })).toThrow(/removed in v9/);
  const migrated = migrateSpecV8(spec).spec;
  expect(validateSpec(migrated).errors).toEqual([]);
  expect(compileChart(migrated, { width: 600, height: 400 }).marks.length).toBeGreaterThan(0);
});
it('reports removed fields on the compile path like validation, with JSON Pointer paths', () => {
  const spec = { layer: [{ ...base, darkMode: 'auto' }] };
  expect(validateSpec(spec).errors.map((error) => error.path)).toContain('/layer/0/darkMode');
  expect(() => compileChart(spec, { width: 600, height: 400 })).toThrow(
    /^Invalid spec:\n\/layer\/0\/darkMode was removed in v9\. .*Run migrateSpecV8/,
  );
});
it.each([
  'arc',
  'waffle',
  'parliament',
])('rejects %s encoding.y even when theta is authored', (mark) => {
  const spec = {
    mark,
    data: [{ k: 'a', v: 1, old: 2 }],
    encoding: {
      y: { field: 'old', type: 'quantitative' },
      theta: { field: 'v', type: 'quantitative' },
      color: { field: 'k', type: 'nominal' },
    },
  };
  const error = validateSpec(spec).errors.find((e) => e.path === '/encoding/y');
  expect(error?.message).toMatch(/Remove encoding\.y; encoding\.theta/);
  expect(() => compileChart(spec, { width: 600, height: 400 })).toThrow(/\/encoding\/y/);
  expect(migrateSpecV8(spec).spec.encoding).not.toHaveProperty('y');
});
it('scopes annotation label to range and refline annotations', () => {
  const spec = {
    ...base,
    annotations: [
      { type: 'text', x: 1, y: 2, text: 'Peak', label: 'Old' },
      { type: 'refline', y: 2, label: 'Target' },
      { type: 'range', y1: 1, y2: 2, label: 'Band' },
    ],
  };
  const errors = validateSpec(spec).errors;
  expect(errors.map((error) => error.path)).toEqual(['/annotations/0/label']);
  expect(errors[0].message).toMatch(/no effect on text annotations.*text/);
  const migrated = migrateSpecV8(spec, { styling: 'v9' });
  expect(migrated.spec.annotations[0]).not.toHaveProperty('label');
  expect(migrated.spec.annotations.slice(1).map((a) => a.label)).toEqual(['Target', 'Band']);
  expect(migrated.repairs).toContainEqual({
    path: '/annotations/0/label',
    from: 'Old',
    to: undefined,
    reason: 'Removed: label had no effect on text annotations.',
  });
  expect(validateSpec(migrated.spec).valid).toBe(true);
});

const order = { field: 'x' };
const area = { ...base, mark: 'area', encoding: { ...base.encoding, order } };
const orderError = (mark: string, path = '/encoding/order') => ({
  path,
  message: `Spec error: encoding.order applies to area or density marks, not "${mark}". Remove it or use mark: "area".`,
});
const orderErrors = (spec: unknown) =>
  validateSpec(spec).errors.map(({ path, message }) => ({ path, message }));

it('accepts order on area and rejects it when authored on other marks', () => {
  expect(orderErrors(area)).toEqual([]);
  for (const mark of ['bar', { type: 'line' }, 'point']) {
    const nonArea = {
      ...area,
      mark,
      encoding: { ...area.encoding, x: { field: 'x', type: 'ordinal' } },
    };
    const error = orderError(typeof mark === 'string' ? mark : mark.type);
    expect(orderErrors(nonArea)).toEqual([error]);
    expect(() => compileChart(nonArea, { width: 680, height: 400 })).toThrow(error.message);
  }
});

it('ignores parent order on a line layer but rejects order authored on that child', () => {
  const layered = {
    data: area.data,
    encoding: { ...area.encoding, x: { field: 'x', type: 'ordinal' }, order: { field: 'rank' } },
    layer: [{ mark: 'area', data: [{ x: 1, y: 2, rank: 1 }] }, { mark: 'line' }],
  };
  expect(orderErrors(layered)).toEqual([]);
  const authored = { ...layered, layer: [layered.layer[0], { mark: 'line', encoding: { order } }] };
  expect(orderErrors(authored)).toEqual([orderError('line', '/layer/1/encoding/order')]);
  const error = orderError('line', '/layer/1/encoding/order');
  expect(() =>
    compileLayer(authored as Parameters<typeof compileLayer>[0], { width: 680, height: 400 }),
  ).toThrow(new Error(`Invalid spec:\n${error.path}: ${error.message}`));
});

it('validates the shape of shared order only on area leaves that inherit it', () => {
  const layered = {
    data: base.data,
    encoding: { ...base.encoding, x: { field: 'x', type: 'ordinal' }, order: 'x' },
  };
  // The grammar rejects a string order wherever it is authored; the area leaf that inherits it
  // still gets the targeted shape message.
  expect(validateSpec({ ...layered, layer: [{ mark: 'line' }] }).errors).toEqual([
    {
      code: 'INVALID_TYPE',
      path: '/encoding/order',
      message: 'Expected object at /encoding/order, got "x"',
      suggestion: 'Provide object here.',
    },
  ]);
  expect(orderErrors({ ...layered, layer: [{ mark: 'area' }, { mark: 'line' }] })).toEqual([
    { path: '/encoding/order', message: 'encoding.order must be an object.' },
  ]);
});

it.each([
  [{ field: 'unknown' }, '/encoding/order/field', 'DATA_FIELD_MISSING'],
  [{ field: 'x', sort: 'sideways' }, '/encoding/order/sort', 'INVALID_VALUE'],
  [{ field: 'x', type: 'date' }, '/encoding/order/type', 'INVALID_VALUE'],
  [{}, '/encoding/order/field', 'MISSING_FIELD'],
  [null, '/encoding/order', 'INVALID_TYPE'],
  ['x', '/encoding/order', 'INVALID_TYPE'],
])('validates the order channel %j', (input, path, code) => {
  const spec = { ...area, encoding: { ...area.encoding, order: input } };
  expect(validateSpec(spec).errors.map(({ path, code }) => [path, code])).toEqual([[path, code]]);
});

it('rejects order authored in a non-area breakpoint override', () => {
  const point = { ...base, overrides: { full: { encoding: { order } } } };
  const error = orderError('point', '/overrides/full/encoding/order');
  expect(orderErrors(point)).toEqual([error]);
  expect(() => compileChart(point, { width: 680, height: 400 })).toThrow(
    new Error(`Invalid spec:\n${error.path}: ${error.message}`),
  );
});

it('validates order on an authored density mark before sugar expansion', () => {
  const spec = {
    ...base,
    mark: 'density',
    data: [{ x: 1, y: 2, category: 'A', region: 'East' }],
    encoding: {
      ...base.encoding,
      color: { field: 'category', type: 'nominal' },
      detail: { field: 'region', type: 'nominal' },
    },
  };
  for (const field of ['category', 'region'])
    expect(orderErrors({ ...spec, encoding: { ...spec.encoding, order: { field } } })).toEqual([]);
  expect(orderErrors({ ...spec, encoding: { ...spec.encoding, order: 'x' } })).toEqual([
    { path: '/encoding/order', message: 'encoding.order must be an object.' },
  ]);
  const invalid = { ...spec, encoding: { ...spec.encoding, order: { field: 'x' } } };
  const message =
    'Spec error: encoding.order.field "x" must name a density grouping field: "category", "region".';
  const path = '/encoding/order/field';
  expect(orderErrors(invalid)).toEqual([{ path, message }]);
  expect(() => compileChart(invalid, { width: 680, height: 400 })).toThrow(
    new Error(`Invalid spec:\n${path}: ${message}`),
  );
  const breakpoint = { ...spec, overrides: { full: { encoding: { order } } } };
  expect(() => compileChart(breakpoint, { width: 680, height: 400 })).toThrow(
    new Error(`Invalid spec:\n/overrides/full${path}: ${message}`),
  );
});

import { describe, expect, it } from 'vitest';
import { validateSpec } from '../compiler/validate';
import { compileGraph } from '../graphs/compile-graph';
import { migrateSpecV8, type SpecRepair } from '../migration/v8';
import { type MigrationResult, migrateSpecV9 } from '../migration/v9';

const bar = {
  mark: 'bar',
  data: [
    { region: 'North', sales: 12 },
    { region: 'South', sales: 7 },
  ],
  encoding: {
    x: { field: 'region', type: 'nominal' },
    y: { field: 'sales', type: 'quantitative' },
  },
  chrome: { title: 'Sales by region' },
};

const graph = {
  type: 'graph',
  nodes: [
    { id: 'a', party: 'blue', subtitel: 'a data field, not config' },
    { id: 'b', party: 'red' },
  ],
  edges: [{ source: 'a', target: 'b', weight: 3 }],
};

const changes = (result: MigrationResult) =>
  result.repairs.map(({ path, from, to }) => ({ path, from, to }));

const settled = (spec: unknown): MigrationResult => ({
  spec,
  valid: true,
  repairs: [],
  errors: [],
});

// Independent of the product: decode the pointer by hand and write `from` back in reverse order.
function restore(spec: unknown, repairs: readonly SpecRepair[]): unknown {
  const copy = structuredClone(spec);
  for (const { path, from } of [...repairs].reverse()) {
    const tokens = path
      .split('/')
      .slice(1)
      .map((token) => token.replaceAll('~1', '/').replaceAll('~0', '~'));
    const key = tokens.pop() as string;
    let owner = copy as Record<string, unknown>;
    for (const token of tokens) owner = owner[token] as Record<string, unknown>;
    if (from === undefined) delete owner[key];
    else Object.defineProperty(owner, key, { value: from, enumerable: true, writable: true });
  }
  return copy;
}

describe('migrateSpecV9 on charts', () => {
  it('keeps an unknown key by default and reports what the strict validator reports', () => {
    const authored = { ...bar, chrome: { ...bar.chrome, subtitel: 'Draft subtitle' } };
    const before = structuredClone(authored);
    const result = migrateSpecV9(authored);
    expect(result.spec).toEqual(before);
    expect(result.repairs).toEqual([]);
    expect(result.errors).toEqual(validateSpec(before).errors);
    expect(result.valid).toBe(validateSpec(before).valid);
    expect(authored).toEqual(before);
  });

  it('returns a copy that shares no container with the caller', () => {
    const result = migrateSpecV9(bar);
    const spec = result.spec as typeof bar;
    spec.data[0].sales = 99;
    spec.chrome.title = 'Edited';
    expect(bar.data[0].sales).toBe(12);
    expect(bar.chrome.title).toBe('Sales by region');
  });

  it('keeps semantic errors and their suggestions from the destination validator', () => {
    const authored = {
      ...bar,
      encoding: { ...bar.encoding, y: { field: 'revenue', type: 'quantitative' } },
    };
    const result = migrateSpecV9(authored, { stripUnknown: true });
    expect(result.valid).toBe(false);
    expect(result.repairs).toEqual([]);
    expect(result.errors.map(({ code, path }) => [code, path])).toContainEqual([
      'DATA_FIELD_MISSING',
      '/encoding/y/field',
    ]);
    expect(result.errors).toEqual(validateSpec(authored).errors);
  });

  it('removes confirmed unknown keys on request, with exact escaped pointers, and restores them', () => {
    const authored = {
      ...bar,
      data: bar.data.map((row) => ({ ...row, subtitel: 1, 'odd/~column': 2 })),
      chrome: { ...bar.chrome, subtitel: 'Draft subtitle' },
      mark: { type: 'bar', colr: 'red' },
      seriesStyles: { 'North/~': { strokeWidth: 2, strokWidth: 3 } },
      fields: { sales: { unit: 'USD', provenance: 'ledger' } },
    };
    const before = structuredClone(authored);
    const result = migrateSpecV9(authored, { stripUnknown: true });
    expect(changes(result)).toEqual([
      { path: '/chrome/subtitel', from: 'Draft subtitle', to: undefined },
      { path: '/seriesStyles/North~1~0/strokWidth', from: 3, to: undefined },
      { path: '/mark/colr', from: 'red', to: undefined },
    ]);
    expect(result.spec).toEqual({
      ...before,
      chrome: { title: 'Sales by region' },
      mark: { type: 'bar' },
      seriesStyles: { 'North/~': { strokeWidth: 2 } },
    });
    expect(result.valid).toBe(true);
    expect(restore(result.spec, result.repairs)).toEqual(before);
    expect(migrateSpecV9(result.spec, { stripUnknown: true })).toEqual(settled(result.spec));
    expect(authored).toEqual(before);
  });

  it('requires an explicit true before removing any field', () => {
    const authored = { ...bar, unexpected: 'keep' };
    for (const options of [
      { stripUnknown: 'false' },
      { stripUnknown: 1 },
      null,
      Object.create({ stripUnknown: true }),
    ]) {
      const result = migrateSpecV9(authored, options);
      expect(result.spec).toEqual(authored);
      expect(result.repairs).toEqual([]);
    }
  });

  it('changes only the configuration path when a data row shares that object', () => {
    const shared = { title: 'Ledger', subtitel: 'keep in data' };
    const authored = {
      ...bar,
      data: [{ ...bar.data[0], raw: shared }],
      chrome: shared,
      source: 'A',
    };
    const before = structuredClone(authored);
    const result = migrateSpecV9(authored, { stripUnknown: true });
    expect(result.spec).toEqual({
      ...bar,
      data: before.data,
      chrome: { title: 'Ledger', source: 'A' },
    });
    expect(restore(result.spec, result.repairs)).toEqual(before);
    expect(authored).toEqual(before);
  });

  it('does not remove an option from an aliased payload when the credit is absent', () => {
    const chrome = { title: 'Ledger', subtitel: 'keep in data' };
    const authored = { ...bar, data: [{ ...bar.data[0], raw: chrome }], chrome };
    const result = migrateSpecV9(authored, { stripUnknown: true });
    expect(result.spec).toEqual({ ...bar, data: authored.data, chrome: { title: 'Ledger' } });
    expect(restore(result.spec, result.repairs)).toEqual(authored);
  });

  it('keeps repair records independent of later edits to the migrated copy', () => {
    // The removed value is also referenced from an open data row, which stays in the copy.
    const shared = { light: 'red' };
    const authored = {
      ...bar,
      data: [{ ...bar.data[0], palette: shared }, bar.data[1]],
      mark: { type: 'bar', colr: shared },
    };
    const result = migrateSpecV9(authored, { stripUnknown: true });
    const spec = result.spec as { data: { palette: { light: string } }[] };
    spec.data[0].palette.light = 'blue';
    expect(changes(result)).toEqual([
      { path: '/mark/colr', from: { light: 'red' }, to: undefined },
    ]);
  });

  it('removes an own __proto__ key without touching any prototype', () => {
    const typo = JSON.parse('{"__proto__":{"publisher":"newsroom"},"bad~/key":{"raw":0}}');
    const authored = { ...bar, ...typo };
    const result = migrateSpecV9(authored, { stripUnknown: true });
    expect(changes(result)).toEqual([
      { path: '/__proto__', from: { publisher: 'newsroom' }, to: undefined },
      { path: '/bad~0~1key', from: { raw: 0 }, to: undefined },
    ]);
    expect(result.spec).toEqual(bar);
    expect(Object.getPrototypeOf(result.spec)).toBe(Object.prototype);
    expect(Object.hasOwn(Object.prototype, 'publisher')).toBe(false);
    expect(Object.hasOwn(authored, '__proto__')).toBe(true);
  });

  it('keeps own __proto__ keys and null prototypes in the default copy', () => {
    const chrome = Object.assign(Object.create(null), { title: 'Untyped chrome' });
    const authored = { ...bar, chrome, ...JSON.parse('{"__proto__":{"a":1}}') };
    const spec = migrateSpecV9(authored).spec as Record<string, unknown>;
    expect(Object.getPrototypeOf(spec)).toBe(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(spec, '__proto__')?.value).toEqual({ a: 1 });
    expect(Object.getPrototypeOf(spec.chrome)).toBe(null);
  });

  it('never guesses an enum, coerces a type or removes a key from an unidentified branch', () => {
    const authored = {
      ...bar,
      legend: { position: 'middle' },
      chrome: { title: 42 },
      encoding: { ...bar.encoding, color: { condition: { bogus: 1 }, value: 'red', extra: 2 } },
      mark: { type: 'histogramish', colr: 1 },
    };
    const before = structuredClone(authored);
    const result = migrateSpecV9(authored, { stripUnknown: true });
    expect(result.repairs).toEqual([]);
    expect(result.spec).toEqual(before);
    expect(result.valid).toBe(false);
  });

  it('copies cyclic and shared values without walking them forever', () => {
    const row: Record<string, unknown> = { region: 'North', sales: 12 };
    row.self = row;
    const authored = { ...bar, data: [row, row] };
    const spec = migrateSpecV9(authored).spec as { data: Record<string, unknown>[] };
    expect(spec.data[0]).not.toBe(row);
    expect(spec.data[0].self).toBe(spec.data[0]);
    expect(spec.data[1]).toBe(spec.data[0]);
  });

  it('leaves an application envelope and other unrecognized documents unchanged', () => {
    const envelope = { id: 'doc-1', spec: { ...bar, source: 'Ledger' }, saved: '2026-01-01' };
    const result = migrateSpecV9(envelope, { stripUnknown: true });
    expect(result.spec).toEqual(envelope);
    expect(result.repairs).toEqual([]);
    expect(result.valid).toBe(false);
    expect(migrateSpecV9('bar chart').spec).toBe('bar chart');
    expect(migrateSpecV9(null).errors.map(({ code }) => code)).toEqual(['INVALID_TYPE']);
  });
});

describe('migrateSpecV9 source credits', () => {
  it('preserves leaf and nested layer credits for editorial review when stripping unknown keys', () => {
    const input = {
      data: bar.data,
      chrome: { source: 'Regional totals' },
      layer: [
        { mark: 'bar', encoding: bar.encoding, source: 'Census' },
        {
          source: 'National series',
          layer: [{ mark: 'bar', encoding: bar.encoding, source: 'Statistics office' }],
        },
      ],
    };
    const original = structuredClone(input);
    const result = migrateSpecV9(input, { stripUnknown: true });
    expect(result).toMatchObject({ valid: false, repairs: [], spec: original });
    expect(result.errors.map(({ path }) => path).sort()).toEqual([
      '/layer/0/source',
      '/layer/1/layer/0/source',
      '/layer/1/source',
    ]);
    expect(input).toEqual(original);
  });

  it('moves a top-level source into a new chrome object and records the container for rollback', () => {
    const { chrome: _chrome, ...untitled } = bar;
    const authored = { ...untitled, title: 'Sales by region', source: 'Company ledger' };
    const result = migrateSpecV9(authored);
    expect(changes(result)).toEqual([
      { path: '/source', from: 'Company ledger', to: undefined },
      { path: '/chrome', from: undefined, to: {} },
      { path: '/chrome/source', from: undefined, to: 'Company ledger' },
    ]);
    expect(result.spec).toEqual({
      ...untitled,
      title: 'Sales by region',
      chrome: { source: 'Company ledger' },
    });
    expect(restore(result.spec, result.repairs)).toStrictEqual(authored);
    expect(migrateSpecV9(result.spec)).toEqual(settled(result.spec));
  });

  it('adds the credit beside existing chrome on charts and layers', () => {
    const layer = { layer: [bar], chrome: { title: 'Layered' }, source: 'Company ledger' };
    const result = migrateSpecV9(layer);
    expect(result.spec).toEqual({
      layer: [bar],
      chrome: { title: 'Layered', source: 'Company ledger' },
    });
    expect(restore(result.spec, result.repairs)).toEqual(layer);
  });

  it('keeps both credits for review when chrome already has a source', () => {
    for (const source of ['Company ledger', 'Survey']) {
      const authored = { ...bar, source, chrome: { ...bar.chrome, source: 'Company ledger' } };
      const result = migrateSpecV9(authored, { stripUnknown: false });
      expect(migrateSpecV9(authored, { stripUnknown: true })).toEqual(result);
      expect(result.spec).toEqual(authored);
      expect(result.repairs).toEqual([]);
    }
  });

  it('leaves a non-string source, malformed chrome, an unidentified chart or a non-chart family alone', () => {
    const inputs = [
      { ...bar, source: { text: 'Company ledger' } },
      { ...bar, chrome: 'Sales', source: 'Company ledger' },
      // A chart the checker cannot place in one grammar branch gives no confirmed unknown key.
      { ...bar, mark: 'histogramish', source: 'Company ledger' },
      {
        type: 'table',
        data: bar.data,
        columns: [{ key: 'region' }],
        source: 'Company ledger',
      },
    ];
    for (const authored of inputs) {
      const result = migrateSpecV9(authored);
      expect(result.spec).toEqual(authored);
      expect(result.repairs).toEqual([]);
    }
  });
});

describe('migrateSpecV9 graph stagger', () => {
  it.each([
    ['2D with fields', {}, { delay: 75, order: 'value' }],
    ['2D empty object', { dimensions: 2 }, {}],
    ['3D', { dimensions: 3 }, { delay: 40 }],
  ])('replaces an object stagger with true on a %s graph', (_label, dimensions, stagger) => {
    const authored = {
      ...graph,
      ...dimensions,
      animation: { enter: { duration: 400, stagger }, update: { duration: 200 } },
    };
    const before = structuredClone(authored);
    const result = migrateSpecV9(authored, { stripUnknown: true });
    expect(changes(result)).toEqual([
      { path: '/animation/enter/stagger', from: stagger, to: true },
    ]);
    const expected = {
      ...before,
      animation: { enter: { duration: 400, stagger: true }, update: { duration: 200 } },
    };
    expect(result.spec).toEqual(expected);
    expect(result.valid).toBe(true);
    expect(restore(result.spec, result.repairs)).toEqual(before);
    expect(migrateSpecV9(result.spec)).toEqual(settled(expected));
    expect(authored).toEqual(before);
  });

  it('lets a repaired 2D graph compile where the original is rejected', () => {
    const authored = { ...graph, animation: { enter: { stagger: { delay: 75 } } } };
    const viewport = { width: 600, height: 400 };
    expect(() => compileGraph(authored, viewport)).toThrow(/animation\/enter\/stagger/);
    expect(() => compileGraph(migrateSpecV9(authored).spec, viewport)).not.toThrow();
  });

  it.each([
    ['true', true],
    ['false', false],
    ['null', null],
    ['an array', [1]],
    ['a string', 'value'],
  ])('leaves %s for the validator to judge', (_label, stagger) => {
    const authored = { ...graph, animation: { enter: { stagger } } };
    const result = migrateSpecV9(authored);
    expect(result.spec).toEqual(authored);
    expect(result.repairs).toEqual([]);
  });

  it('never rewrites a graph node attribute when fixing a reused animation object', () => {
    const animation = { enter: { stagger: { delay: 30 } } };
    const nodes = [{ ...graph.nodes[0], animation }, graph.nodes[1]];
    const authored = { ...graph, animation, nodes };
    const result = migrateSpecV9(authored);
    expect(result.spec).toEqual({ ...authored, animation: { enter: { stagger: true } } });
    expect(restore(result.spec, result.repairs)).toEqual(authored);
  });

  it('keeps object stagger on charts and on other graph phases', () => {
    const chart = { ...bar, animation: { enter: { stagger: { delay: 75, order: 'value' } } } };
    expect(migrateSpecV9(chart)).toEqual(settled(chart));
    const omitted = { ...graph, animation: { enter: { duration: 300 } } };
    expect(migrateSpecV9(omitted)).toEqual(settled(omitted));
    const update = { ...graph, animation: { update: { stagger: { delay: 75 } } } };
    expect(migrateSpecV9(update).repairs).toEqual([]);
  });

  it('keeps arbitrary node and edge attributes when unknown keys are removed', () => {
    const result = migrateSpecV9(graph, { stripUnknown: true });
    expect(result).toEqual(settled(graph));
  });
});

describe('migrateSpecV9 sequence companions', () => {
  const step = { id: 'first', atMs: 500, durationMs: 300, spec: {} };

  it('reports companion paths as JSON Pointers and removes an escaped unknown key on request', () => {
    const input = { version: 1, steps: [{ ...step, spec: { 'extra~/key': false } }] };
    const before = structuredClone(input);
    const report = migrateSpecV9(input, { kind: 'sequence' });
    expect(report.spec).toEqual(before);
    expect(report.repairs).toEqual([]);
    expect(report.errors.map(({ code, path }) => [code, path])).toEqual([
      ['INVALID_VALUE', '/steps/0/spec/extra~0~1key'],
    ]);
    const fixed = migrateSpecV9(input, { kind: 'sequence', stripUnknown: true });
    expect(changes(fixed)).toEqual([
      { path: '/steps/0/spec/extra~0~1key', from: false, to: undefined },
    ]);
    expect(fixed.spec).toEqual({ version: 1, steps: [step] });
    expect(fixed.valid).toBe(true);
    expect(restore(fixed.spec, fixed.repairs)).toEqual(before);
    expect(input).toEqual(before);
  });

  it('keeps a key containing a dot whole in the pointer', () => {
    const input = { version: 1, steps: [{ ...step, spec: { 'encoding.y': 1 } }] };
    const report = migrateSpecV9(input, { kind: 'sequence' });
    expect(report.errors.map(({ path }) => path)).toEqual(['/steps/0/spec/encoding.y']);
  });

  it('rechecks the schedule after repairs and keeps a timing conflict for review', () => {
    const duplicate = { version: 1, steps: [step, { ...step, atMs: 1000 }] };
    const report = migrateSpecV9(duplicate, { kind: 'sequence', stripUnknown: true });
    expect(report.valid).toBe(false);
    expect(report.spec).toEqual(duplicate);
    expect(report.repairs).toEqual([]);
    expect(report.errors.map(({ code, path }) => [code, path])).toEqual([
      ['INVALID_VALUE', '/steps/1/id'],
    ]);
  });

  it('reports a missing required member and a non-object companion', () => {
    const missing = migrateSpecV9({ version: 1 }, { kind: 'sequence' });
    expect(missing.errors.map(({ code, path }) => [code, path])).toEqual([
      ['MISSING_FIELD', '/steps'],
    ]);
    const scalar = migrateSpecV9(5, { kind: 'sequence' });
    expect(scalar.errors.map(({ code, path }) => [code, path])).toEqual([['INVALID_VALUE', '']]);
  });
});

describe('v8 to v9 to v10 documents', () => {
  it('upgrades a v8 table through both helpers to a document the v10 validator accepts', () => {
    const v8 = {
      type: 'table',
      darkMode: true,
      compact: true,
      data: bar.data,
      columns: [{ key: 'region' }, { key: 'sales' }],
      chrome: { title: 'Sales' },
    };
    const before = structuredClone(v8);
    const v9 = migrateSpecV8(v8, { styling: 'v9' });
    expect(v9.repairs.map(({ path }) => path)).toEqual(['/darkMode', '/density', '/compact']);
    const v10 = migrateSpecV9(v9.spec, { stripUnknown: true });
    expect(v10).toEqual(
      settled({
        type: 'table',
        density: 'condensed',
        data: bar.data,
        columns: [{ key: 'region' }, { key: 'sales' }],
        chrome: { title: 'Sales' },
      }),
    );
    expect(v8).toEqual(before);
  });

  it('leaves a race unchanged in the v8 helper, which predates races', () => {
    const race = {
      type: 'race',
      data: [
        { team: 'A', week: 1, points: 3 },
        { team: 'B', week: 1, points: 5 },
      ],
      encoding: {
        y: { field: 'team', type: 'nominal' },
        x: { field: 'points', type: 'quantitative' },
        time: { field: 'week', type: 'ordinal' },
      },
      darkMode: true,
    };
    for (const styling of ['v8', 'v9'] as const) {
      const result = migrateSpecV8(race, { styling });
      expect(result).toEqual({ spec: race, repairs: [] });
      expect(result.spec).not.toBe(race);
    }
  });
});

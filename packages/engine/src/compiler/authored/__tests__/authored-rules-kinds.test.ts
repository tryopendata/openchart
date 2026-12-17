/** Generated structural checks agree with Ajv on real and mutated documents in every family. */
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { closedObjects } from '../../../../../../scripts/verification/closed-objects.mjs';
import inputs from '../../../../../../scripts/verification/inputs.json';
import { sequence as ratesSequence } from '../../../sequence/__tests__/rates';
import type { AuthoredReport } from '../contract';
import {
  checkBarList,
  checkChart,
  checkGraph,
  checkLayer,
  checkMap,
  checkRace,
  checkSankey,
  checkSequence,
  checkTable,
  checkTileMap,
} from '../index';

type Check = (input: unknown) => AuthoredReport;

function schema(file: string) {
  const url = new URL(`../../../../../core/schema/${file}.schema.json`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8'));
}

const viz = schema('vizspec');
const seq = schema('sequence');
const ajv = new Ajv({ strict: false });

const FAMILIES: Record<string, { check: Check; definition: string; document: typeof viz }> = {
  chart: { check: checkChart, definition: 'ChartSpec', document: viz },
  layer: { check: checkLayer, definition: 'LayerSpec', document: viz },
  table: { check: checkTable, definition: 'TableSpec', document: viz },
  graph: { check: checkGraph, definition: 'GraphSpec', document: viz },
  sankey: { check: checkSankey, definition: 'SankeySpec', document: viz },
  tilemap: { check: checkTileMap, definition: 'TileMapSpec', document: viz },
  map: { check: checkMap, definition: 'GeoMapSpec', document: viz },
  barlist: { check: checkBarList, definition: 'BarListSpec', document: viz },
  race: { check: checkRace, definition: 'RaceSpec', document: viz },
  sequence: { check: checkSequence, definition: 'SequenceSpec', document: seq },
};

const accepts = Object.fromEntries(
  Object.entries(FAMILIES).map(([kind, { definition, document }]) => [
    kind,
    ajv.compile({
      $ref: `#/definitions/${encodeURIComponent(definition)}`,
      definitions: document.definitions,
    }),
  ]),
);

function kindOf(spec: Record<string, unknown>): string {
  if (typeof spec.type === 'string') return spec.type;
  return spec.layer ? 'layer' : 'chart';
}

function brief(report: AuthoredReport) {
  return {
    errors: report.errors.map(({ code, path }) => ({ code, path })),
    unknownPaths: report.unknownPaths,
  };
}

const bar = inputs.find((row) => row.id === 'comparison/bar-basic')?.spec as Record<
  string,
  unknown
>;

describe('real documents', () => {
  it('accepts every frozen input the published grammar accepts, without unknown paths', () => {
    const kinds = new Set<string>();
    for (const { id, spec } of inputs) {
      const kind = kindOf(spec as Record<string, unknown>);
      kinds.add(kind);
      expect(accepts[kind](spec), id).toBe(true);
      expect(FAMILIES[kind].check(spec), id).toEqual({ errors: [], unknownPaths: [] });
    }
    expect([...kinds].sort()).toEqual(
      Object.keys(FAMILIES)
        .filter((k) => k !== 'sequence')
        .sort(),
    );
  });

  it('accepts a sequence companion with ranges, compound points and filtered steps', () => {
    const doc = ratesSequence();
    expect(accepts.sequence(doc)).toBe(true);
    expect(checkSequence(doc)).toEqual({ errors: [], unknownPaths: [] });
  });
});

// Every closed object's minimal document, with each value inside replaced by a wrong shape or
// removed. The checker must accept exactly what Ajv accepts.
const REPLACEMENTS: unknown[] = [null, 'x', 1.5, -1, 0, true, [], [1], {}, { 'bad~/key': 1 }];

function* pointers(value: unknown, path: string[] = []): Generator<string[]> {
  yield path;
  if (value && typeof value === 'object')
    for (const [key, child] of Object.entries(value)) yield* pointers(child, [...path, key]);
}

function replaced(doc: unknown, path: string[], next: unknown, remove = false): unknown {
  if (path.length === 0) return next;
  const copy = structuredClone(doc) as Record<string, unknown>;
  let parent = copy;
  for (const key of path.slice(0, -1)) parent = parent[key] as Record<string, unknown>;
  const last = path[path.length - 1];
  if (remove && !Array.isArray(parent)) delete parent[last];
  else parent[last] = next;
  return copy;
}

describe('one-change mutations agree with Ajv', () => {
  for (const [kind, { check, definition, document }] of Object.entries(FAMILIES)) {
    // One test per closed object keeps large families inside the same test timeout
    // as smaller ones and identifies the exact schema branch on a failure.
    const cases = [...closedObjects(document, definition)];
    if (!cases.length) throw new Error(`No closed objects for ${definition}`);
    for (const [index, { valid, path: pointer }] of cases.entries()) {
      it(`${kind} ${index} at ${pointer || '/'}: accepts and rejects the same documents`, () => {
        for (const path of pointers(valid)) {
          const variants = [...REPLACEMENTS.map((next) => replaced(valid, path, next))];
          if (path.length > 0) variants.push(replaced(valid, path, undefined, true));
          for (const doc of variants) {
            const report = check(doc);
            const label = `${kind} ${JSON.stringify(doc)} ${JSON.stringify(brief(report))}`;
            expect(report.errors.length === 0, label).toBe(accepts[kind](doc));
            const flagged = new Set(report.errors.map((error) => error.path));
            for (const unknown of report.unknownPaths)
              expect(flagged.has(unknown), label).toBe(true);
          }
        }
      });
    }
  }
});

describe('chart diagnostics', () => {
  it.each([
    ['a misspelled chrome field', { chrome: { subtitel: 'B' } }, '/chrome/subtitel', 'subtitle'],
    ['a misspelled theme field', { theme: { colours: {} } }, '/theme/colours', 'colors'],
  ])('reports %s once with a spelling suggestion and marks it removable', (_, extra, path, hint) => {
    const report = checkChart({ ...bar, ...extra });
    expect(brief(report)).toEqual({
      errors: [{ code: 'INVALID_VALUE', path }],
      unknownPaths: [path],
    });
    expect(report.errors[0].suggestion).toContain(`"${hint}"`);
  });

  it('rejects an unknown legend position with the allowed values and nothing to remove', () => {
    const report = checkChart({ ...bar, legend: { position: 'middle' } });
    expect(brief(report)).toEqual({
      errors: [{ code: 'INVALID_VALUE', path: '/legend/position' }],
      unknownPaths: [],
    });
    expect(report.errors[0].suggestion).toContain('"top"');
  });

  it('rejects a wrongly typed theme color at its own path', () => {
    const report = checkChart({ ...bar, theme: { colors: { text: 42 } } });
    expect(brief(report).errors).toEqual([{ code: 'INVALID_TYPE', path: '/theme/colors/text' }]);
  });

  it('reports a misspelled mark as one merged error and infers no removals', () => {
    const report = checkChart({ ...bar, mark: 'barr', chrome: { subtitel: 'B' } });
    expect(brief(report)).toEqual({
      errors: [
        { code: 'INVALID_VALUE', path: '/mark' },
        { code: 'INVALID_VALUE', path: '/chrome/subtitel' },
      ],
      unknownPaths: [],
    });
    expect(report.errors[0].suggestion).toContain('Did you mean "bar"?');
  });

  it('points a misspelled mark object type at the type field', () => {
    const report = checkChart({ ...bar, mark: { type: 'lin' } });
    expect(brief(report)).toEqual({
      errors: [{ code: 'INVALID_VALUE', path: '/mark/type' }],
      unknownPaths: [],
    });
    expect(report.errors[0].suggestion).toContain('Did you mean "line"?');
  });

  it('keeps unknown keys of an identified transform and withholds them when none is identified', () => {
    const filter = { filter: { field: 'country', equal: 'US' } };
    expect(brief(checkChart({ ...bar, transform: [{ ...filter, extra: 1 }] }))).toEqual({
      errors: [{ code: 'INVALID_VALUE', path: '/transform/0/extra' }],
      unknownPaths: ['/transform/0/extra'],
    });
    const guessed = checkChart({ ...bar, transform: [{ filtr: filter.filter }] });
    expect(guessed.errors.length).toBeGreaterThan(0);
    expect(guessed.unknownPaths).toEqual([]);
  });

  it('distinguishes null from an omitted field and accepts a zero width', () => {
    expect(checkChart({ ...bar, width: 0 })).toEqual({ errors: [], unknownPaths: [] });
    expect(brief(checkChart({ ...bar, chrome: null })).errors).toEqual([
      { code: 'INVALID_TYPE', path: '/chrome' },
    ]);
    const { encoding: _, ...withoutEncoding } = bar;
    expect(brief(checkChart(withoutEncoding)).errors).toEqual([
      { code: 'MISSING_FIELD', path: '/encoding' },
    ]);
  });

  it('rejects nonfinite numbers that Ajv would let through', () => {
    for (const width of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(brief(checkChart({ ...bar, width })).errors).toEqual([
        { code: 'INVALID_TYPE', path: '/width' },
      ]);
    }
  });

  it('rejects malformed data arrays at the offending element', () => {
    expect(brief(checkChart({ ...bar, data: 'rows' })).errors).toEqual([
      { code: 'INVALID_TYPE', path: '/data' },
    ]);
    const rows = bar.data as object[];
    expect(brief(checkChart({ ...bar, data: [rows[0], 7] })).errors).toEqual([
      { code: 'INVALID_TYPE', path: '/data/1' },
    ]);
  });

  it('never reads into data columns, even ones named like options or holding cycles', () => {
    const row = JSON.parse('{"theme":"x","mark":1,"bad~/key":2,"__proto__":{"a":1}}');
    row.self = row;
    const doc = { ...bar, data: [...(bar.data as object[]), row] };
    expect(checkChart(doc)).toEqual({ errors: [], unknownPaths: [] });
  });

  it('escapes dictionary keys in the pointers it reports', () => {
    const report = checkChart({ ...bar, seriesStyles: { 'a/b~c': { lineStyel: 'dashed' } } });
    expect(brief(report)).toEqual({
      errors: [{ code: 'INVALID_VALUE', path: '/seriesStyles/a~1b~0c/lineStyel' }],
      unknownPaths: ['/seriesStyles/a~1b~0c/lineStyel'],
    });
  });

  it('reports a cyclic configuration object instead of recursing', () => {
    const chrome: Record<string, unknown> = { title: 'A' };
    chrome.subtitle = chrome;
    const report = checkChart({ ...bar, chrome });
    const cycle = report.errors.find((error) => error.path === '/chrome/subtitle');
    expect(cycle?.message).toBe('Circular reference at /chrome/subtitle');
    expect(report.unknownPaths).toEqual([]);
    const layer: Record<string, unknown> = { data: bar.data, encoding: bar.encoding };
    layer.layer = [layer];
    expect(checkLayer(layer).errors.map(({ path, message }) => ({ path, message }))).toContainEqual(
      {
        path: '/layer/0',
        message: 'Circular reference at /layer/0',
      },
    );
  });

  it('leaves the authored document untouched', () => {
    const doc = structuredClone({ ...bar, chrome: { subtitel: 'B' }, mark: 'barr' });
    const before = structuredClone(doc);
    checkChart(Object.freeze(doc));
    expect(doc).toEqual(before);
  });
});

describe('sequence diagnostics', () => {
  const base = ratesSequence();

  it('rejects a step named intro, which the companion reserves', () => {
    const steps = [{ ...base.steps[0], id: 'intro' }, ...base.steps.slice(1)];
    expect(brief(checkSequence({ ...base, steps })).errors).toEqual([
      { code: 'INVALID_VALUE', path: '/steps/0/id' },
    ]);
  });

  it('requires a duration of zero when the intro has no style', () => {
    const report = checkSequence({ ...base, intro: { style: 'none', durationMs: 5 } });
    expect(brief(report).errors).toEqual([{ code: 'INVALID_VALUE', path: '/intro/durationMs' }]);
  });

  it('requires both ends of a range annotation', () => {
    const annotations = [{ id: 'spring', type: 'range', x1: '2024-03-01' }];
    const report = checkSequence({ ...base, annotations, steps: [], intro: base.intro });
    expect(brief(report).errors).toContainEqual({
      code: 'MISSING_FIELD',
      path: '/annotations/0/x2',
    });
  });

  it('rejects a reference line placed on both axes', () => {
    const annotations = [{ id: 'goal', type: 'refline', x: '2024-03-01', y: 50 }];
    const report = checkSequence({ ...base, annotations });
    expect(brief(report)).toEqual({
      errors: [{ code: 'INVALID_VALUE', path: '/annotations/0' }],
      unknownPaths: [],
    });
  });
});

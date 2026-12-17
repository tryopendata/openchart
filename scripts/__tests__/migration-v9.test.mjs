/** Exercise the stored-document upgrade via the same package exports that publishers import. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '@opendata-ai/openchart-engine';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import fixtures from '../verification/inputs.json' with { type: 'json' };

const bar = fixtures.find(row => row.id === 'comparison/bar-basic').spec;
const graph = fixtures.find(row => row.spec.type === 'graph').spec;
const race = fixtures.find(row => row.spec.type === 'race').spec;
const viewport = { width: 680, height: 400 };
const changes = report => report.repairs.map(({ path, from, to }) => ({ path, from, to }));

test('v8 styling cannot add chart-only layout options to a race introduced in v9.1', () => {
  for (const styling of ['v8', 'v9']) {
    assert.deepEqual(engine.migrateSpecV8(race, { styling }), { spec: race, repairs: [] });
  }
});

test('migration reports a typo and retains its value until explicit removal is requested', () => {
  const authored = {
    ...bar, chrome: { ...bar.chrome, subtitel: 'An unpublished subtitle' },
    data: bar.data.map(row => ({ ...row, subtitel: 1, 'bad~/key': 2 })),
  };
  const before = structuredClone(authored);
  const report = engine.migrateSpecV9(authored);
  assert.equal(report.valid, false);
  assert.deepEqual(report.spec, before);
  assert.deepEqual(report.repairs, []);
  assert.deepEqual(report.errors.map(({ code, path }) => [code, path]), [['INVALID_VALUE', '/chrome/subtitel']]);
  assert.match(report.errors[0].suggestion, /subtitle/);
  report.spec.data[0].subtitel = 4;
  const repaired = engine.migrateSpecV9(authored, { stripUnknown: true });
  const expected = { ...before, chrome: bar.chrome };
  assert.deepEqual(changes(repaired), [
    { path: '/chrome/subtitel', from: 'An unpublished subtitle', to: undefined },
  ]);
  assert.deepEqual(repaired.spec, expected);
  assert.equal(repaired.valid, true);
  assert.deepEqual(repaired.errors, []);
  assert.equal(renderStaticSVG(repaired.spec, viewport), renderStaticSVG(expected, viewport));
  assert.deepEqual(engine.migrateSpecV9(repaired.spec), { spec: expected, valid: true, repairs: [], errors: [] });
  repaired.spec.chrome.subtitel = repaired.repairs[0].from;
  assert.deepEqual(repaired.spec, before);
  assert.deepEqual(authored, before);
});

test('a saved chart credit moves into chrome, renders, and is restored from the repairs', () => {
  const authored = { ...bar, source: 'UN World Population Prospects' };
  const before = structuredClone(authored);
  const expected = { ...bar, chrome: { ...bar.chrome, source: 'UN World Population Prospects' } };
  assert.throws(() => renderStaticSVG(authored, viewport), {
    message: 'Invalid spec:\n/source: Unknown field "source" at the top level',
  });
  const report = engine.migrateSpecV9(authored);
  assert.deepEqual(changes(report), [
    { path: '/source', from: 'UN World Population Prospects', to: undefined },
    { path: '/chrome/source', from: undefined, to: 'UN World Population Prospects' },
  ]);
  assert.deepEqual(report.spec, expected);
  assert.equal(report.valid, true);
  assert.deepEqual(report.errors, []);
  assert.match(renderStaticSVG(report.spec, viewport), />UN World Population Prospects</);
  assert.deepEqual(engine.migrateSpecV9(report.spec), { spec: expected, valid: true, repairs: [], errors: [] });
  delete report.spec.chrome.source;
  report.spec.source = report.repairs[0].from;
  assert.deepEqual(report.spec, before);
  assert.deepEqual(authored, before);
});

test('removal cannot coerce a bad enum or change a property on Object.prototype', () => {
  const typo = JSON.parse('{"__proto__":{"publisher":"newsroom"},"bad~/key":{"raw":0}}');
  const authored = { ...bar, ...typo, legend: { position: 'middle' } };
  const repaired = engine.migrateSpecV9(authored, { stripUnknown: true });
  assert.equal(repaired.valid, false);
  assert.deepEqual(repaired.spec, { ...bar, legend: { position: 'middle' } });
  assert.deepEqual(changes(repaired).sort((a,b) => a.path.localeCompare(b.path)), [
    { path: '/__proto__', from: { publisher: 'newsroom' }, to: undefined },
    { path: '/bad~0~1key', from: { raw: 0 }, to: undefined },
  ]);
  assert.deepEqual(repaired.errors.map(({code, path}) => [code, path]), [['INVALID_VALUE', '/legend/position']]);
  assert.equal(Object.hasOwn(Object.prototype, 'publisher'), false);
});

test('only a recognized graph gets the deprecated stagger repair', () => {
  const old = { delay: 75, order: 'value' };
  const authored = { ...graph, animation: { enter: { stagger: old } } };
  const expected = { ...graph, animation: { enter: { stagger: true } } };
  const result = engine.migrateSpecV9(authored);
  assert.deepEqual(changes(result), [{ path: '/animation/enter/stagger', from: old, to: true }]);
  assert.equal(result.valid, true);
  assert.deepEqual(result.spec, expected);
  assert.deepEqual(engine.migrateSpecV9(result.spec), { spec: expected, valid: true, repairs: [], errors: [] });
  assert.throws(() => engine.compileGraph(authored, viewport), /\/animation\/enter\/stagger/);
  assert.doesNotThrow(() => engine.compileGraph(result.spec, viewport));
  const chart = { ...bar, animation: authored.animation };
  assert.deepEqual(engine.migrateSpecV9(chart), { spec: chart, valid: true, repairs: [], errors: [] });
});

test('sequence migration keeps a reversible JSON Pointer and rechecks the complete schedule', () => {
  const base = fixtures.find(row => row.id === 'behavior/chart-sequence').spec;
  const step = { id: 'first', atMs: 500, durationMs: 300, spec: {} };
  const expected = { version: 1, steps: [step] };
  const input = { version: 1, steps: [{ ...step, spec: { 'extra~/key': false } }] };
  const report = engine.migrateSpecV9(input, { kind: 'sequence' });
  assert.equal(report.valid, false);
  assert.deepEqual(report.errors.map(e => e.path), ['/steps/0/spec/extra~0~1key']);
  assert.deepEqual(report.spec, input);
  const fixed = engine.migrateSpecV9(input, { kind: 'sequence', stripUnknown: true });
  assert.deepEqual(changes(fixed), [{ path: '/steps/0/spec/extra~0~1key', from: false, to: undefined }]);
  assert.equal(fixed.valid, true);
  assert.deepEqual(fixed.spec, expected);
  assert.equal(engine.prepareSequence(base, fixed.spec, viewport).ok, true);
  const duplicate = { version: 1, steps: [step, { ...step, atMs: 1000 }] };
  const conflict = engine.migrateSpecV9(duplicate, { kind: 'sequence', stripUnknown: true });
  assert.equal(conflict.valid, false);
  assert.deepEqual(conflict.spec, duplicate);
  assert.deepEqual(conflict.repairs, []);
  assert.deepEqual(conflict.errors.map(e => e.path), ['/steps/1/id']);
});

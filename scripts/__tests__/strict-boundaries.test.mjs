/** Every public compiler must reject mistakes while the caller can still find the authored field. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '@opendata-ai/openchart-engine';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import fixtures from '../verification/inputs.json' with { type: 'json' };

const compilers = {
  chart: engine.compileChart,
  layer: engine.compileLayer,
  table: engine.compileTable,
  graph: engine.compileGraph,
  sankey: engine.compileSankey,
  tilemap: engine.compileTileMap,
  map: engine.compileGeoMap,
  barlist: engine.compileBarList,
  race: engine.prepareRace,
};
const viewport = { width: 680, height: 400 };
const family = spec => spec.type ?? (spec.layer ? 'layer' : 'chart');

for (const [kind, compile] of Object.entries(compilers)) {
  const { spec } = fixtures.find(row => family(row.spec) === kind);
  test(`${kind} preserves a nested typo's authored path across the public entry points`, () => {
    const invalid = { ...spec, chrome: { ...spec.chrome, subtitel: 'Missing credit' } };
    const copy = structuredClone(invalid);
    const verdict = engine.validateSpec(invalid);
    assert.equal(verdict.valid, false);
    assert.equal(verdict.spec, null);
    assert.equal("normalized" in verdict, false);
    assert.deepEqual(verdict.errors.map(({ path, code }) => ({ path, code })), [
      { path: '/chrome/subtitel', code: 'INVALID_VALUE' },
    ]);
    assert.match(verdict.errors[0].suggestion, /subtitle/);
    assert.throws(() => engine.compile(invalid), /\/chrome\/subtitel/);
    assert.throws(() => compile(invalid, viewport), /\/chrome\/subtitel/);
    if (kind !== 'graph' && kind !== 'sankey')
      assert.throws(() => renderStaticSVG(invalid, viewport), /\/chrome\/subtitel/);
    assert.deepEqual(invalid, copy);
    assert.deepEqual(engine.validateSpec(spec).errors, []);
    assert.doesNotThrow(() => compile(spec, viewport));
  });
}

const bar = fixtures.find(row => row.id === 'comparison/bar-basic').spec;
for (const [path, patch] of [
  ['/title/subtitel', { title: { text: 'A', subtitel: 'B' } }],
  ['/data/values2', { data: { values: bar.data, values2: [] } }],
  ['/encoding/x', { encoding: { ...bar.encoding, x: 'population' } }],
  ['/encoding/color/typo', { encoding: { ...bar.encoding, color: { value: 'red', typo: 1 } } }],
  ['/bad~0~1key', { 'bad~/key': 0 }],
]) {
  test(`rejects ${path} before transformation`, () => {
    const invalid = { ...bar, ...patch };
    const before = structuredClone(invalid);
    const verdict = engine.validateSpec(invalid);
    assert.deepEqual(verdict.errors.map(error => error.path), [path]);
    assert.throws(() => engine.compileChart(invalid, viewport), error =>
      !(error instanceof TypeError) && error.message.includes(path));
    assert.deepEqual(invalid, before);
  });
}

test('generic validation and chart layout preserve valid wrapped data and arbitrary column names', () => {
  const rows = bar.data.map(row => ({ ...row, chrome: 'news', 'typo~/': 0 }));
  const wrapped = { ...bar, data: { values: rows } };
  const plain = { ...bar, data: rows };
  assert.deepEqual(engine.validateSpec(wrapped),{valid:true,errors:[],spec:wrapped});
  assert.deepEqual(engine.compile(wrapped).spec.data, rows);
  // The default SVG ID depends on the original input, including the wrapper.
  const options = { ...viewport, idPrefix: 'equivalent' };
  assert.equal(renderStaticSVG(wrapped, options), renderStaticSVG(plain, options));
});

for (const value of [null, false, 'bar', 3, []]) {
  test(`static rendering gives the compiler error for ${JSON.stringify(value)}`, () => {
    const [error] = engine.validateSpec(value).errors;
    assert.throws(() => renderStaticSVG(value, viewport), {
      name: 'Error',
      message: `Invalid spec:\n${error.message}`,
    });
  });
}

test('static rendering reports invalid input before hashing it for SVG IDs', () => {
  const invalid = { ...bar, chrome: { subtitle: 42 } };
  invalid.chrome.subtitle = invalid.chrome;
  assert.throws(() => renderStaticSVG(invalid, viewport), { name: 'Error', message: /\/chrome\/subtitle/ });
});

test('an export height overrides only valid bar list heights', () => {
  const base = fixtures.find(row => row.spec.type === 'barlist').spec;
  for (const height of ['full', -4, null, NaN]) {
    const invalid = { ...base, height };
    assert.throws(() => renderStaticSVG(invalid, viewport), { name: 'Error', message: /\/height/ });
    assert.equal(invalid.height, height);
  }
  const options = { ...viewport, idPrefix: 'figure' };
  const expected = renderStaticSVG({ ...base, height: viewport.height }, options);
  for (const height of ['auto', 220, undefined])
    assert.equal(renderStaticSVG({ ...base, height }, options), expected);
});

test('a supplied SVG ID prefix supports opaque circular row metadata', () => {
  const data = structuredClone(bar.data);
  data[0].metadata = data[0];
  const spec = { ...bar, data };
  assert.throws(() => renderStaticSVG(spec, viewport), error =>
    error.name === 'Error' && error.message.includes('idPrefix') && error.cause instanceof TypeError);
  const options = { ...viewport, idPrefix: 'region' };
  assert.equal(renderStaticSVG(spec, options), renderStaticSVG(bar, options));
});

for (const [kind, channels] of [
  ['map', ['key']],
  ['sankey', ['source', 'target', 'value']],
]) {
  const spec = fixtures.find(row => row.spec.type === kind).spec;
  for (const key of channels) {
    test(`${kind} requires a type on its ${key} channel`, () => {
      const invalid = structuredClone(spec);
      delete invalid.encoding[key].type;
      const path = `/encoding/${key}/type`;
      assert.throws(() => compilers[kind](invalid, viewport), error =>
        error.name === 'Error' && error.message.includes(path));
      assert.deepEqual(engine.validateSpec(invalid).errors.map(error => error.path), [path]);
    });
  }
}

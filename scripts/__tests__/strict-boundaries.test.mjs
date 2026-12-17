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
    assert.equal(verdict.normalized, null);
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
  assert.deepEqual(engine.validateSpec(wrapped).errors, []);
  assert.deepEqual(engine.compile(wrapped).spec.data, rows);
  assert.equal(renderStaticSVG(wrapped, viewport), renderStaticSVG(plain, viewport));
});

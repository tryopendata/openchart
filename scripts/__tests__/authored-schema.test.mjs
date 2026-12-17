/** Published schemas must accept the same authoring shortcuts as the chart compiler. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileChart, compileLayer } from '@opendata-ai/openchart-engine';
import Ajv from 'ajv';
import chartSchema from '../../packages/core/schema/chart.schema.json' with { type: 'json' };
import vizSchema from '../../packages/core/schema/vizspec.schema.json' with { type: 'json' };
import fixtures from '../verification/inputs.json' with { type: 'json' };

const options = { width: 680, height: 400 };
const { data, encoding } = fixtures.find(row => row.id === 'comparison/bar-basic').spec;
const chart = { mark: 'bar', data, encoding };
const { x, y } = encoding;
const viz = new Ajv({ strict: false }).compile(vizSchema);
const charts = new Ajv({ strict: false }).compile(chartSchema);

for (const [name, accepts] of [['chart', charts], ['vizspec', viz]]) {
  test(`${name} accepts a values wrapper with the same rendered marks as bare data`, () => {
    const wrapped = { ...chart, data: { values: data } };
    assert.deepEqual(compileChart(wrapped, options).marks, compileChart(chart, options).marks);
    assert.equal(accepts(wrapped), true);
  });

  test(`${name} keeps wrappers closed and standalone fields required`, () => {
    for (const value of [{}, { values: null }, { values: data, valuess: data }, { values: 'data' }]) {
      assert.equal(accepts({ ...chart, data: value }), false, JSON.stringify(value));
    }
    assert.equal(accepts({ mark: 'bar', encoding }), false);
    assert.equal(accepts({ mark: 'bar', data }), false);
    assert.equal(accepts({ ...chart, encoding: { x: 'population', y } }), false);
    assert.equal(accepts({ ...chart, encoding: { x, y, color: { value: '#246' } } }), true);
    assert.equal(accepts({ ...chart, title: { text: 'A', subtitle: 'B' } }), true);
    assert.equal(accepts({ ...chart, title: { text: 'A', subtitel: 'B' } }), false);
  });
}

for (const [name, layer] of [
  ['complete inheritance', { data, encoding, layer: [{ mark: 'bar' }] }],
  ['partial inheritance', { data, encoding: { x }, layer: [{ mark: 'bar', encoding: { y } }] }],
  ['nested inheritance', { data, encoding, layer: [{ layer: [{ mark: 'bar' }] }] }],
]) {
  test(`vizspec accepts ${name} while rendering the same bars`, () => {
    const explicit = { layer: [chart] };
    assert.deepEqual(compileLayer(layer, options).marks, compileLayer(explicit, options).marks);
    assert.equal(viz(layer), true);
  });
}

test('layer inheritance keeps child configuration closed and preserves open data columns', () => {
  const layer = leaf => ({ data, encoding, layer: [leaf] });
  for (const leaf of [
    { mark: 'bar', encodng: {} },
    { mark: { type: 'bar', typo: true } },
    { mark: 'bar', encoding: { x: { ...x, axis: { grid: 'maybe' } } } },
    { mark: 'bar', encoding: { y: { ...y, type: 'wrong' } } },
    { mark: 'bar', encoding: { wrong: y } },
    { mark: 'bar', data: null },
  ]) assert.equal(viz(layer(leaf)), false, JSON.stringify(leaf));
  const extra = { ...data[0], 'foo~/bar': 'newsroom', theme: 'publications' };
  assert.equal(viz({ ...chart, data: [extra] }), true);
});

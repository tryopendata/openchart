/** Compare authored validation of small, layered and dense inputs, including the rejection path. */
import assert from 'node:assert/strict';
import { validateSpec } from '@opendata-ai/openchart-engine';
import fixtures from './inputs.json' with { type: 'json' };

const chart = id => fixtures.find(row => row.id === id).spec;
const series = chart('change-over-time/line-series');
const dense = {
  ...series,
  data: Array.from({ length: 6000 }, (_, i) => ({
    ...series.data[i % series.data.length],
    date: new Date(Date.UTC(2000, 0, 1 + i)).toISOString(),
  })),
};

function measure(spec, valid) {
  const verify = () => {
    const verdict = validateSpec(spec);
    assert.equal(verdict.valid, valid, JSON.stringify(verdict.errors[0]));
    return verdict.errors.map(({ path, code }) => [path, code]);
  };
  const failures = verify();
  assert.deepEqual(failures, valid ? [] : [['/chrome', 'INVALID_TYPE']]);
  const durations = [];
  const batch = 50;
  for (let trial = -10; trial < 51; trial++) {
    const start = performance.now();
    for (let i = 0; i < batch; i++) validateSpec(spec);
    if (trial >= 0) durations.push((performance.now() - start) * 1000 / batch);
  }
  assert.deepEqual(verify(), failures);
  durations.sort((a, b) => a - b);
  return { medianUs: durations[25], p95Us: durations[48], failures };
}

const spare = Object.fromEntries(Array.from({ length: 160 }, (_, i) => [`spare${i}`, i]));
const cases = {
  sparse: {
    mark: 'point',
    data: Array.from({ length: 6000 }, (_, i) => i % 100 === 99 ? { x: i, y: i / 2 } : {}),
    encoding: { x: { field: 'x' }, y: { field: 'y' } },
  },
  wide: { ...series, data: dense.data.slice(0, 100).map(row => ({ ...spare, ...row })) },
  small: chart('comparison/bar-basic'),
  dense,
  layered: chart('composition/layer-bars-rule'),
};
const results = {};
for (const [name, spec] of Object.entries(cases)) {
  results[name] = {
    accepted: measure(spec, true),
    rejected: measure({ ...spec, chrome: 42 }, false),
  };
}
console.log(JSON.stringify({ runtime: process.version, results }, null, 2));

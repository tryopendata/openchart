/** The published generation entry against both schemas, the cookbook data and the live-check cases. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import chartSchema from '@opendata-ai/openchart-core/schema/chart.schema.json' with { type: 'json' };
import * as engine from '@opendata-ai/openchart-engine';
import {
  anthropicFormat,
  openAIFormat,
  prepareChartGeneration,
} from '@opendata-ai/openchart-engine/generation';
import Ajv from 'ajv';
import { CASES } from '../generation-live/cases.mjs';
import { runLiveCheck } from '../generation-live/check.mjs';
import { grade } from '../generation-live/grade.mjs';

const root = resolve(import.meta.dirname, '../..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const ajv = () => new Ajv({ strict: false });
const matchesChart = ajv().compile(chartSchema);
const [revenueCase] = CASES;

function prepare({ fields }) {
  const generation = prepareChartGeneration({ fields, marks: ['bar', 'line'] });
  assert.ok(generation.ok);
  return generation.value;
}

for (const testCase of CASES) {
  test(`the ${testCase.id} response fits the compact schema and plots the right values`, () => {
    const generation = prepare(testCase);
    const matches = ajv().compile(generation.schema);
    assert.ok(matches(testCase.response), JSON.stringify(matches.errors));
    assert.deepEqual(grade(testCase, generation, testCase.response), []);
    const { kind, spec } = generation.decode(testCase.response, testCase.rows).value;
    assert.equal(kind, testCase.plotted ? 'chart' : 'unsupported');
    if (kind === 'unsupported') return;
    assert.ok(matchesChart(spec), JSON.stringify(matchesChart.errors));
    // The title and guide choices survive the trip back, so an existing chart can be sent again.
    assert.deepEqual(generation.encode(spec), { ok: true, value: testCase.response });
  });
}

test('the revenue case holds the cookbook rows and none of their values reach the model', () => {
  const recipe = read('docs/agent-patterns.md').split('## 10. Aggregation')[1];
  const { data } = JSON.parse(recipe.match(/```json\n([\s\S]*?)\n```/)[1]);
  assert.deepEqual(revenueCase.rows, data);
  const { schema } = prepare(revenueCase);
  const sent = JSON.stringify([anthropicFormat(schema), openAIFormat(schema), revenueCase.response.chart.x]);
  for (const { region, revenue } of data) {
    assert.ok(!sent.includes(region) && !sent.includes(String(revenue)), region);
  }
});

test('an invented field fails both the compact schema and the decoder', () => {
  const generation = prepare(revenueCase);
  const output = structuredClone(revenueCase.response);
  output.chart.x.field = 'profit';
  assert.equal(ajv().compile(generation.schema)(output), false);
  assert.deepEqual(generation.decode(output, revenueCase.rows), {
    ok: false,
    errors: [
      {
        code: 'INVALID_VALUE',
        path: '/chart/x/field',
        message: '"profit" is not one of the allowed values.',
        suggestion: 'Use one of: revenue.',
      },
    ],
  });
});

test('the guide records the size of the compact and the full schema within 10%', () => {
  const [, ...recorded] = read('docs/generating-specs.md').match(
    /compact schema for these two fields is ([\d.]+) kB[^.]*?chart\.schema\.json` is ([\d.]+) kB/,
  );
  [prepare(revenueCase).schema, chartSchema].forEach((schema, index) => {
    const actual = Buffer.byteLength(JSON.stringify(schema)) / 1000;
    const written = Number(recorded[index]);
    assert.ok(Math.abs(actual - written) / actual < 0.1, `The guide says ${written} kB, now ${actual} kB.`);
  });
});

test('the compact chart in the guide compiles to the cookbook totals', () => {
  const blocks = [...read('docs/generating-specs.md').matchAll(/^```js\n([\s\S]*?)\n```/gm)];
  const script = blocks.map(([, code]) => code).find((code) => code.includes('prepareChartGeneration'));
  const run = spawnSync(process.execPath, ['--input-type=module'], {
    cwd: root,
    input: script,
    encoding: 'utf8',
  });
  assert.equal(run.stderr, '');
  assert.equal(
    run.stdout,
    `[
  [ 'region', 'Sum of revenue' ],
  [ 'West', 80000 ],
  [ 'East', 103000 ],
  [ 'Central', 60000 ]
]
`,
  );
});

test('the generation entry is separate from the engine root', async () => {
  const entry = await import('@opendata-ai/openchart-engine/generation');
  assert.deepEqual(Object.keys(entry).sort(), ['anthropicFormat', 'openAIFormat', 'prepareChartGeneration']);
  for (const name of Object.keys(entry)) assert.ok(!(name in engine), name);
});

for (const [script, key] of [
  ['anthropic', 'ANTHROPIC_API_KEY'],
  ['openai', 'OPENAI_API_KEY'],
]) {
  test(`the ${script} live check does nothing without a key`, () => {
    const { [key]: _, ...env } = process.env;
    const run = spawnSync(process.execPath, [`scripts/generation-live/${script}.mjs`], {
      cwd: root,
      env,
      encoding: 'utf8',
    });
    assert.deepEqual(
      [run.status, run.stdout, run.stderr],
      [0, `Skipped the ${script} live check: ${key} is not set. Nothing was sent.\n`, ''],
    );
  });
}

test('a live record keeps each result, including a wrong chart and a failed request', async () => {
  const asked = [];
  const ask = async ({ prompt }) => {
    asked.push(prompt);
    const testCase = CASES.find((entry) => prompt.endsWith(entry.prompt));
    if (testCase.id === 'count') throw new Error('The response stopped with max_tokens.');
    if (testCase.id === 'layered-marks') return { text: JSON.stringify(CASES[4].response), model: 'm-1' };
    if (testCase.id === 'grouped-bars') {
      const output = structuredClone(testCase.response);
      output.chart.y.stack = 'unset';
      return { text: JSON.stringify(output), model: 'm-1' };
    }
    return { text: JSON.stringify(testCase.response), model: 'm-1' };
  };
  const record = await runLiveCheck({ provider: 'p', model: 'm', format: openAIFormat, ask });
  assert.equal(asked[0], 'Columns: region (nominal), revenue (quantitative)\n\nShow total revenue by region as a bar chart.');
  const { date, cases, ...summary } = record;
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(summary, { provider: 'p', model: 'm', passed: false });
  assert.deepEqual(
    cases.map(({ id, passed, problems }) => [id, passed, problems]),
    [
      ['revenue-by-region', true, []],
      ['grouped-bars', false, ['stack is undefined.']],
      ['stacked-without-guides', true, []],
      ['nested-filter', true, []],
      ['count', false, ['Error: The response stopped with max_tokens.']],
      ['layered-marks', false, ['Drew a chart for a request the format cannot express.']],
    ],
  );
  assert.equal(cases[0].schemaBytes, Buffer.byteLength(JSON.stringify(prepare(revenueCase).schema)));
});

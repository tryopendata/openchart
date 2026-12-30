/** Verify the reviewed publication output from built packages, including non-static families. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { compileChart, validateSpec } from '@opendata-ai/openchart-engine';
import Ajv from 'ajv';
import schema from '@opendata-ai/openchart-core/schema' with { type: 'json' };
import reference from '../verification/v10-output.json' with { type: 'json' };
import original from '../verification/v9-output.json' with { type: 'json' };
import fixtures from '../verification/inputs.json' with { type: 'json' };

const matchesSchema = new Ajv({ strict: false }).compile(schema);

test('the v9 publication corpus is accepted by both the schema and compiler', () => {
  for (const { id, spec } of fixtures) {
    assert.ok(matchesSchema(spec), id + ' ' + JSON.stringify(matchesSchema.errors));
    const verdict = validateSpec(spec);
    assert.deepEqual({ valid: verdict.valid, errors: verdict.errors }, { valid: true, errors: [] }, id);
  }
});

const basicBar = fixtures.find(({ id }) => id === 'comparison/bar-basic').spec;
const defects = [
  ['/chrome/subtitel', { chrome: { ...basicBar.chrome, subtitel: 'misspelled' } }],
  ['/theme/colours', { theme: { colours: {} } }],
  ['/legend/position', { legend: { position: 'middle' } }],
  ['/theme/colors/text', { theme: { colors: { text: 42 } } }],
];

for (const [path, patch] of defects) {
  test(`strict validation catches the v9 grammar discrepancy at ${path}`, () => {
    const spec = { ...basicBar, ...patch };
    assert.equal(matchesSchema(spec), false);
    const errors = validateSpec(spec).errors;
    assert.deepEqual(errors.map(problem => [problem.path, problem.code]), [
      [path, path === '/theme/colors/text' ? 'INVALID_TYPE' : 'INVALID_VALUE'],
    ]);
    assert.throws(() => compileChart(spec, { width: 680, height: 400 }), error =>
      error instanceof Error && error.message.includes(path));
  });
}

test('all frozen widths, modes and render routes reproduce the reviewed v10 output', t => {
  const directory = mkdtempSync(join(tmpdir(), 'openchart-control-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const output = join(directory, 'render');
  execFileSync('bun', [
    'scripts/verification/capture.mjs',
    output,
    'scripts/verification/inputs.json',
  ]);
  const { inputsSha256, results } = JSON.parse(readFileSync(join(output, 'manifest.json'), 'utf8'));
  assert.equal(inputsSha256, reference.inputsSha256);
  assert.equal(inputsSha256, original.inputsSha256);
  // Check the actual inline paint too. It wins over the SVG fill attribute.
  const headlineInks = new Map([
    ['style/presets-broadsheet', '#1a1714'],
    ['style/presets-essay', '#1c1917'],
    ['style/presets-wire', '#171717'],
  ]);
  const cases = {};
  for (const result of results) {
    const key = [result.demo, result.route, result.width, result.darkMode].join(' ');
    assert.ok(!Object.hasOwn(cases, key), 'Duplicate render case ' + key);
    const ink = headlineInks.get(result.demo);
    if (ink && result.darkMode === 'off') {
      const svg = readFileSync(join(output, result.file), 'utf8');
      const title = svg.match(/<text [^>]*class="oc-title"[^>]*>/)?.[0];
      assert.ok(title?.includes('style="fill: ' + ink + ';'), key);
      assert.ok(title.includes('fill="' + ink + '"'), key);
    }
    cases[key] = createHash('sha256').update(JSON.stringify(result)).digest('hex');
  }
  const changed = Object.keys({ ...reference.cases, ...cases })
    .filter(key => cases[key] !== reference.cases[key]);
  if (changed.length && process.env.UPDATE_V10_OUTPUT === '1' && process.env.CI === undefined) {
    const file = new URL('../verification/v10-output.json', import.meta.url);
    const ordered = {};
    for (const key of Object.keys({ ...original.cases, ...cases })) {
      if (Object.hasOwn(cases, key)) ordered[key] = cases[key];
    }
    writeFileSync(file, JSON.stringify({ ...reference, cases: ordered }, null, 2) + '\n');
    t.diagnostic('Updated v10-output.json for ' + changed.join(', '));
    return;
  }
  assert.deepEqual(cases, reference.cases, new Error([
    'v10-output.json is out of date for ' + changed.join(', ') + '.',
    'First compare the SVGs with main. In both built checkouts run',
    'bun scripts/verification/capture.mjs NEW_OUTPUT_DIRECTORY scripts/verification/inputs.json',
    'To accept the changes, run UPDATE_V10_OUTPUT=1 node --test scripts/__tests__/publication-controls.test.mjs',
  ].join('\n')));
  assert.deepEqual(Object.keys(reference.cases), Object.keys(original.cases));
});

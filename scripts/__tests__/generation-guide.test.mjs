/** Exercise the guide as copied and run the llms generator without rewriting tracked outputs. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import schema from '@opendata-ai/openchart-core/schema' with { type: 'json' };
import sequenceSchema from '@opendata-ai/openchart-core/schema/sequence.schema.json' with {
  type: 'json',
};
import {
  compileChart,
  prepareSequence,
  validateSequence,
  validateSpec,
} from '@opendata-ai/openchart-engine';
import Ajv from 'ajv';

const root = resolve(import.meta.dirname, '../..');
const guide = readFileSync(join(root, 'docs/generating-specs.md'), 'utf8');
const cookbook = readFileSync(join(root, 'docs/agent-patterns.md'), 'utf8');
const size = { width: 640, height: 400 };

function jsonBlocks(text) {
  return Array.from(text.matchAll(/^```json[^\n]*\n([\s\S]*?)\n```/gm), (m) => JSON.parse(m[1]));
}

function generatedGuide(t) {
  const directory = mkdtempSync(join(tmpdir(), 'openchart-guide-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  mkdirSync(join(directory, 'scripts'));
  for (const name of ['packages', 'docs']) {
    symlinkSync(join(root, name), join(directory, name), 'dir');
  }
  const generator = 'scripts/generate-llms.mjs';
  copyFileSync(join(root, generator), join(directory, generator));
  execFileSync(process.execPath, [generator], { cwd: directory });
  return readFileSync(join(directory, 'llms.txt'), 'utf8');
}

test('generated order examples count rows and draw both layers at the same positions', (t) => {
  const matches = new Ajv({ strict: false }).compile(schema);
  const layouts = jsonBlocks(generatedGuide(t)).map((input) => {
    assert.ok(matches(input), JSON.stringify(matches.errors));
    const validation = validateSpec(input);
    assert.deepEqual(validation, { valid: true, spec: input, errors: [] });
    return compileChart(validation.spec, size);
  });
  assert.deepEqual(
    layouts.map((layout) => layout.marks.map((m) => m.type)),
    [
      ['rect', 'rect'],
      ['line', 'point', 'point'],
    ],
  );
  assert.deepEqual(layouts[0].a11y.dataTableFallback, [
    ['Orders', 'team'],
    [2, 'Blue'],
    [1, 'Gold'],
  ]);
  const [line, ...points] = layouts[1].marks;
  assert.deepEqual(
    points.map((m) => m.data),
    [
      { day: 'Mon', orders: 2 },
      { day: 'Tue', orders: 5 },
    ],
  );
  for (const [i, point] of points.entries()) {
    assert.ok(Math.abs(point.cx - line.points[i].x) < 1e-6);
    assert.ok(Math.abs(point.cy - line.points[i].y) < 1e-6);
  }
});

test('the host accepts only offered measures and keeps missing sales and grouped bars', () => {
  const [, script] = guide.match(/^```js\n([\s\S]*?)\n```/m);
  const probe = `
    import assert from 'node:assert/strict';
    const sales = byTeam('sales');
    assert.deepEqual(sales.table, [
      ['team', 'sales', 'store'], ['Blue', 40, 'North'], ['Blue', 35, 'South'], ['Gold', 55, 'North'],
    ]);
    assert.deepEqual(byTeam('orders').table, [
      ['team', 'orders', 'store'], ['Blue', 3, 'North'], ['Blue', 4, 'South'], ['Gold', 3, 'North'],
    ]);
    assert.equal(sales.spec.data.values[1].sales, null);
    assert.equal(sales.spec.encoding.y.stack, null);
    for (const choice of ['cost', '', null, 0, undefined, { data: [] }]) {
      assert.throws(() => byTeam(choice), { name: 'TypeError', message: 'Choose a measure from sales, orders.' });
    }
  `;
  execFileSync(process.execPath, ['--input-type=module'], { input: script + probe, cwd: root });
});

test('the companion isolates Wind and then restores all series from recipe 1', () => {
  const [input, ...extra] = jsonBlocks(guide);
  assert.deepEqual(extra, []);
  const matches = new Ajv({ strict: false }).compile(sequenceSchema);
  assert.ok(matches(input), JSON.stringify(matches.errors));
  const checked = validateSequence(input);
  assert.equal(checked.ok, true, JSON.stringify(checked.diagnostics));
  const plan = prepareSequence(jsonBlocks(cookbook)[1], checked.value, size);
  assert.equal(plan.ok, true, JSON.stringify(plan.diagnostics));
  const views = input.steps.map((step) => {
    const view = plan.value.resolveStep(step.id);
    assert.equal(view.ok, true, JSON.stringify(view.diagnostics));
    return [step.id, view.value.series];
  });
  assert.deepEqual(views, [
    ['wind', ['Wind']],
    ['all', ['Coal', 'Solar', 'Wind']],
  ]);
});

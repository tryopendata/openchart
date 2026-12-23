/**
 * An application that loads several visualization families from the packed release. Builds it
 * the way a publisher would and checks what each family downloads before it draws, then plants
 * the faults the check exists to catch. `bun run check:mixed-consumer` runs the same builds in
 * Chromium. Needs `bun run build` first.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { drawingProblems, transferProblems } from '../verification/consumers/mixed/browser.mjs';
import { APPS } from '../verification/consumers/mixed/build.mjs';
import { emittedSources, sizeOf, staticClosure } from '../verification/consumers/mixed/graph.mjs';
import { inspectApp } from '../verification/consumers/mixed/inspect.mjs';
import { installMixedConsumer } from '../verification/consumers/mixed/install.mjs';
import { contentProblems, sizeProblems } from '../verification/consumers/mixed/limits.mjs';

/** Rewrites one of the app's own modules as it loads, so its source map still covers the change. */
function edit(file, from, to) {
  return {
    name: 'planted-fault',
    load(id) {
      if (!id.endsWith(`/src/${file}`)) return null;
      const code = readFileSync(id, 'utf8');
      assert.ok(code.includes(from), `${file} no longer contains ${from}`);
      return code.replace(from, to);
    },
  };
}

describe('a packed application with several families', () => {
  let install;
  before(() => {
    install = installMixedConsumer(join(import.meta.dirname, '../..'));
  });
  after(() => install?.remove());

  for (const name of Object.keys(APPS))
    test(`${name}: each family starts with its own code and stays under its limit`, async () => {
      assert.deepEqual((await inspectApp(install, name)).problems, []);
    });

  test('importing an adapter eagerly is reported for every other family', async () => {
    const plugins = [edit('lazy.js', 'import { start }', "import * as table from './table.js';\nwindow.table = table;\nimport { start }")];
    const { problems } = await inspectApp(install, 'reader', { plugins });
    assert.deepEqual(
      problems.filter((problem) => !problem.includes('gzip bytes')),
      ['chart', 'map', 'sequence'].map((family) => `reader: ${family} loads src/table.js before drawing`),
    );
  });

  test('an adapter that never reaches the build stops the check', async () => {
    const plugins = [edit('lazy.js', "import('./map.js')", 'Promise.resolve({})')];
    await assert.rejects(inspectApp(install, 'reader', { plugins }), { message: 'No chunk contains src/map.js' });
  });

  test('a sequence page that loses its player is reported', async () => {
    const plugins = [edit('sequence.js', 'chartSequence(sequence)', 'undefined')];
    const { problems } = await inspectApp(install, 'pages', { plugins });
    assert.deepEqual(problems, ['pages: sequence is missing vanilla/src/sequence/player.ts']);
  });

  test('playback code left in a build without a player is named, wherever it sits', async () => {
    const plugins = [edit('lazy.js', '__PLAYER__ ?', 'true ?')];
    const { problems } = await inspectApp(install, 'reader without playback', { plugins });
    assert.deepEqual(
      problems.filter((problem) => !problem.includes('gzip bytes')),
      ['src/sequence.js', 'vanilla/src/sequence/player.ts'].map((source) => `reader without playback: the build still holds ${source}`),
    );
  });

  test('a chart that loads its GIF export up front is reported', async () => {
    const dist = join(install.consumerRoot, 'node_modules/@opendata-ai/openchart-vanilla/dist');
    const file = readdirSync(dist).find((name) => /^chart-export-gif-.+\.js$/.test(name));
    const plugins = [edit('chart.js', 'import { createChart }', `import * as gif from '${join(dist, file)}';\nwindow.gif = gif;\nimport { createChart }`)];
    const { problems } = await inspectApp(install, 'chart only', { plugins });
    assert.deepEqual(
      problems.filter((problem) => problem.includes('chart-export-gif')),
      ['chart only: chart loads vanilla/src/playback/chart-export-gif.ts before drawing'],
    );
  });

  test('either migration left in a reader that opts out is reported', async () => {
    for (const [kept, version] of [['migrateSpecV8', 'v8'], ['migrateSpecV9', 'v9']]) {
      const plugins = [edit('reader.js', 'window.outcome = outcome;', `window.outcome = outcome;\nwindow.kept = ${kept};`)];
      const { problems } = await inspectApp(install, 'reader without migrations', { plugins });
      const reported = `reader without migrations: table loads engine/src/migration/${version}.ts before drawing`;
      assert.ok(problems.includes(reported), JSON.stringify(problems));
    }
  });

  test('a chart that carries the frame-by-frame GIF encoder is reported', async () => {
    const { chunks, closures } = await inspectApp(install, 'map only');
    const sources = await emittedSources(chunks, closures.map);
    const problems = contentProblems('chart', 'chart', sources, { reader: false, migrations: false });
    assert.deepEqual(
      problems.filter((problem) => problem.includes('gif')),
      ['playback/export-gif', 'gif-frame-encoder', 'gif-encode'].map((file) => `chart loads vanilla/src/${file}.ts before drawing`),
    );
  });
});

test('initial files follow static imports, count a shared file once and leave dynamic imports out', () => {
  const chunk = (code, imports = [], dynamicImports = []) => ({ code, imports, dynamicImports });
  const chunks = new Map([
    ['page.js', chunk('page', ['shared.js'], ['later.js'])],
    ['map.js', chunk('map!', ['shared.js', 'page.js'])],
    ['shared.js', chunk('é', ['page.js'])],
    ['later.js', chunk('later')],
  ]);
  const files = staticClosure(chunks, ['page.js', 'map.js']);
  assert.deepEqual([...files].sort(), ['map.js', 'page.js', 'shared.js']);
  const { files: count, minified } = sizeOf(chunks, files);
  assert.deepEqual({ count, minified }, { count: 3, minified: 10 });
  chunks.delete('shared.js');
  assert.throws(() => staticClosure(chunks, ['page.js']), {
    message: 'page.js imports shared.js, which is not in the build',
  });
});

test('a size at its limit passes, one byte more fails and an unlisted family fails', () => {
  const size = (gzip) => ({ files: 2, minified: 900, gzip });
  const limits = { reader: { table: 300, map: 300 } };
  assert.deepEqual(sizeProblems('reader', { table: size(300), map: size(301), chart: size(1) }, limits), [
    'reader: map loads 301 gzip bytes in 2 files, limit 300',
    'reader: chart has no size limit',
  ]);
});

test('a page that failed, stayed empty, lost its styles or kept its fallback did not draw', () => {
  const drawn = { state: 'drawn', cause: null, errors: [], fallback: false, markup: '<div><svg></svg></div>', styled: true };
  assert.deepEqual(drawingProblems('map', drawn), []);
  assert.deepEqual(drawingProblems('map', { ...drawn, markup: '<div></div>' }), [
    'map reported a drawing but the stage is empty',
  ]);
  assert.deepEqual(drawingProblems('map', { ...drawn, styled: false }), ['map drew without its stylesheet']);
  assert.deepEqual(drawingProblems('map', { ...drawn, fallback: true }), ['map drew but still shows its fallback']);
  assert.deepEqual(drawingProblems('map', { ...drawn, state: 'failed', cause: 'TypeError: gone', fallback: true }), [
    'map ended failed: TypeError: gone',
  ]);
});

test('transfers must match the graph file for file', () => {
  const chunks = new Map([['a.js', { code: 'a' }], ['b.js', { code: 'b' }]]);
  const { gzip } = sizeOf(chunks, ['a.js']);
  const sent = (file, status = 200, bytes = gzip) => ({ file, status, bytes });
  const expected = new Set(['a.js', 'b.js']);
  assert.deepEqual(transferProblems('page', [sent('a.js'), sent('b.js')], chunks, expected), []);
  assert.deepEqual(transferProblems('page', [sent('a.js'), sent('a.js'), sent('c.js')], chunks, expected), [
    'page transferred a.js 2 times',
    "page transferred c.js, which its graph doesn't name",
    'page never requested b.js',
  ]);
  assert.deepEqual(transferProblems('page', [sent('a.js'), sent('b.js', 404, 0)], chunks, expected), [
    'page got 404 for b.js',
  ]);
  assert.deepEqual(transferProblems('page', [sent('a.js'), sent('b.js', 200, gzip + 5)], chunks, expected), [
    `page transferred ${2 * gzip + 5} bytes, its graph has ${2 * gzip}`,
  ]);
});

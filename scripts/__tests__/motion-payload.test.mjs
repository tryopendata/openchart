/**
 * Entrance timing reads settle shares from a generated table, so built consumers
 * that only time entrances carry no keyframes, and the table regenerates from
 * the stops even when it is missing. Static renders never play an entrance, so
 * they carry none of the timing, neither the choreography nor the settle table.
 *
 * The bundle cases read the built packages (run `bun run build` first). The
 * generator cases run against a temporary copy of the sources, never the tree.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { lazyImportsExternal } from '../bundle-boundaries.mjs';
import { consumerMap } from '../check-library-bundle.mjs';
import { STATIC_PNG_PEERS } from '../static-png-peers.mjs';

const require = createRequire(import.meta.resolve('tsup'));
const { build } = require('esbuild');
const { SourceMapConsumer } = require('source-map');

const MOTION = 'packages/core/src/motion/';
const FRAMES = `${MOTION}keyframes.ts`;
const SETTLE = `${MOTION}settle-fractions.generated.ts`;
const TIMING = `${MOTION}choreography.ts`;
/** Part of the oc-pulse description, which only the full KEYFRAMES object carries. */
const DESCRIPTION = 'Live-tile pulse';

/**
 * Bundle a consumer from the built packages and list the sources that emitted code.
 * Unminified output keeps declaration names, so a check can look for one function.
 */
async function bundleConsumer(contents, plugins = [], minify = true) {
  const { outputFiles } = await build({
    ...consumerMap,
    plugins,
    stdin: { contents, resolveDir: resolve('packages/vanilla') },
    bundle: true,
    format: 'esm',
    minify,
    platform: 'browser',
    write: false,
    logLevel: 'error',
    external: [
      'gifenc',
      'happy-dom',
      'three',
      '3d-force-graph',
      'three-spritetext',
      ...STATIC_PNG_PEERS,
    ],
  });
  const map = outputFiles.find((file) => file.path.endsWith('.js.map'));
  const code = outputFiles.find((file) => file.path.endsWith('.js'));
  const sources = new Set();
  // A source listed in the map may have been dropped; only a mapping proves it emitted code.
  await SourceMapConsumer.with(map.text, null, (consumer) => {
    consumer.eachMapping(({ source }) => source && sources.add(source));
  });
  return { sources, code: code.text };
}

const ordinary = [
  [
    'core entrance timing and cleanup',
    `import { ENTRANCE_ROLES, entranceAnchorVars, entranceEndMs, entranceTiming } from '@opendata-ai/openchart-core';
     export { ENTRANCE_ROLES, entranceAnchorVars, entranceEndMs, entranceTiming };`,
  ],
  ['createTable', `export { createTable } from '@opendata-ai/openchart-vanilla';`],
];

for (const [label, contents] of ordinary) {
  test(`${label} times entrances without bundling the keyframes`, async () => {
    const { sources, code } = await bundleConsumer(contents);
    assert.ok(sources.has(TIMING) && sources.has(SETTLE), `${label} should carry entrance timing`);
    assert.equal(sources.has(FRAMES), false, `${label} retained ${FRAMES}`);
    assert.equal(code.includes(DESCRIPTION), false, `${label} retained keyframe descriptions`);
  });
}

const STAMP = 'packages/vanilla/src/animation-vars.ts';
/** Entrance timing functions and the tables they read, by declared name. */
const TIMING_NAMES = [
  'progressTimeMs',
  'anchorMs',
  'entranceAnchorVars',
  'entranceTiming',
  'entranceEndMs',
  'roleBaseDuration',
  'ROLE_DEFS',
  'SCHEDULES',
  'KEYFRAME_SETTLE',
];
/** The two vanilla functions live renders inject into the shared renderers. */
const STAMP_NAMES = ['stampAnimationVars', 'linePointDelays'];

/**
 * Which of `names` the unminified bundle declares at module scope, where esbuild
 * starts the line (and may suffix a renamed one). Locals that share a name don't count.
 */
function declared(code, names) {
  return names.filter((name) => new RegExp(`^(?:function|var) ${name}\\d*\\b`, 'm').test(code));
}

/** Bundle one entry unminified and report what entrance timing it carries. */
async function entranceTimingIn(contents, plugins = []) {
  const { sources, code } = await bundleConsumer(contents, plugins, false);
  return {
    settle: sources.has(SETTLE),
    frames: sources.has(FRAMES),
    stamp: sources.has(STAMP),
    names: declared(code, [...TIMING_NAMES, ...STAMP_NAMES]),
  };
}

// Measured without the lazy boundary: nothing a static render can load may time an entrance.
for (const [label, contents] of [
  ['renderStaticSVG', "export { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';"],
  ['renderStaticPNG', "export { renderStaticPNG } from '@opendata-ai/openchart-vanilla/static-png';"],
]) {
  test(`${label} carries no entrance timing, choreography or settle table`, async () => {
    assert.deepEqual(await entranceTimingIn(contents), {
      settle: false,
      frames: false,
      stamp: false,
      names: [],
    });
  });
}

// Positive controls for the check above: the same names are found where they belong.
test('a live chart carries the timing and the functions it injects', async () => {
  const entry = "export { createChart } from '@opendata-ai/openchart-vanilla';";
  assert.deepEqual(await entranceTimingIn(entry, [lazyImportsExternal]), {
    settle: true,
    frames: false,
    stamp: true,
    names: [...TIMING_NAMES, ...STAMP_NAMES],
  });
});

for (const name of ['createTileMap', 'createBarList', 'createGeoMap', 'createTable']) {
  test(`${name} stamps entrance timing on its live root`, async () => {
    const entry = `export { ${name} } from '@opendata-ai/openchart-vanilla';`;
    const found = await entranceTimingIn(entry, [lazyImportsExternal]);
    assert.deepEqual([found.settle, found.stamp], [true, true]);
    assert.ok(found.names.includes('stampAnimationVars'), found.names.join(', '));
  });
}

test('a direct import of the timing carries the choreography and settle table', async () => {
  const entry = `export { progressTimeMs, anchorMs, entranceAnchorVars, entranceTiming, entranceEndMs, roleBaseDuration } from '@opendata-ai/openchart-core';`;
  assert.deepEqual(await entranceTimingIn(entry), {
    settle: true,
    frames: false,
    stamp: false,
    names: TIMING_NAMES,
  });
});

// These mounts offer GIF on demand. Measure the initial import with the release
// size check's lazy boundary, then verify the encoder separately below.
for (const name of ['createChart', 'createTileMap']) {
  test(`${name} only needs keyframes when GIF export loads`, async () => {
    const entry = `export { ${name} } from '@opendata-ai/openchart-vanilla';`;
    const initial = await bundleConsumer(entry, [lazyImportsExternal]);
    assert.ok(initial.sources.has(TIMING) && initial.sources.has(SETTLE));
    assert.equal(initial.sources.has(FRAMES), false);
    assert.equal(initial.code.includes(DESCRIPTION), false);
    const withGif = await bundleConsumer(entry);
    assert.ok(withGif.sources.has(FRAMES));
    assert.ok(withGif.code.includes(DESCRIPTION));
  });
}

// Catalog comments and DOM selectors are part of the public data. Headless
// timing has no use for either. Cleanup in the browser still needs selectors.
const roleDescription = 'Vertical bars (default)';
const roleSelector = '.oc-mark-bar :is(rect, path)';
for (const [label, entry, description, selectors] of [
  ['public roles', "export { ENTRANCE_ROLES, entranceRole } from '@opendata-ai/openchart-core';", true, true],
  ['timing', "export { entranceEndMs, entranceAnchorVars } from '@opendata-ai/openchart-core';", false, false],
  ['static', "export { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';", false, false],
  ['live', "export { createTileMap } from '@opendata-ai/openchart-vanilla';", false, true],
]) {
  test(`${label} carries only the role metadata it consumes`, async () => {
    const { code } = await bundleConsumer(entry, [lazyImportsExternal]);
    assert.deepEqual(
      { description: code.includes(roleDescription), selectors: code.includes(roleSelector) },
      { description, selectors },
    );
  });
}

const explicit = [
  ['KEYFRAMES', `export { KEYFRAMES } from '@opendata-ai/openchart-core';`],
  ['evalKeyframes', `export { evalKeyframes } from '@opendata-ai/openchart-core';`],
  ['exportGIF', `export { exportGIF } from '@opendata-ai/openchart-vanilla/gif';`],
];

for (const [label, contents] of explicit) {
  test(`${label} keeps the full keyframes`, async () => {
    const { sources, code } = await bundleConsumer(contents);
    assert.ok(sources.has(FRAMES), `${label} is missing ${FRAMES}`);
    assert.ok(code.includes(DESCRIPTION), `${label} is missing keyframe descriptions`);
  });
}

/** Copy what the motion generator reads into a temporary root it can rewrite. */
function copyGeneratorRoot(t) {
  const root = mkdtempSync(join(tmpdir(), 'oc-motion-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync('scripts/generate-motion-css.mjs', join(root, 'scripts/generate-motion-css.mjs'));
  cpSync('packages/core/src', join(root, 'packages/core/src'), { recursive: true });
  cpSync('biome.json', join(root, 'biome.json'));
  symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'dir');
  return root;
}

function generate(root, ...args) {
  const result = spawnSync('bun', [join(root, 'scripts/generate-motion-css.mjs'), ...args], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.error)
    throw new Error(`Cannot run bun for the motion generator: ${result.error.message}`);
  return result;
}

/** Replace one exact substring in a file, failing if it is not there once. */
function edit(path, from, to) {
  const text = readFileSync(path, 'utf8');
  assert.equal(text.split(from).length, 2, `${path} should contain ${from} once`);
  writeFileSync(path, text.replace(from, to));
}

const drift = (path, state) => `Motion drift: ${path} is ${state}. Run: bun run generate:motion\n`;
const STYLES = 'packages/core/src/styles/';
const CSS = ['keyframes.css', 'animation.css', 'table-animation.css'].map((name) => STYLES + name);

test('the settle table regenerates from the stops when it is missing', (t) => {
  const root = copyGeneratorRoot(t);
  rmSync(join(root, SETTLE));

  const checked = generate(root, '--check');
  assert.equal(checked.status, 1);
  assert.equal(checked.stdout, '');
  assert.equal(
    checked.stderr,
    `${drift(SETTLE, 'missing')}Skipped the motion CSS check: choreography.ts cannot load without settle-fractions.generated.ts.\n`,
  );
  assert.equal(existsSync(join(root, SETTLE)), false, '--check must not write the table');

  const written = generate(root);
  assert.equal(written.status, 0, written.stderr);
  for (const path of [SETTLE, ...CSS]) {
    assert.equal(readFileSync(join(root, path), 'utf8'), readFileSync(path, 'utf8'), path);
  }

  const rechecked = generate(root, '--check');
  assert.deepEqual([rechecked.status, rechecked.stderr], [0, '']);
  assert.equal(rechecked.stdout, 'Motion CSS and settle fractions are up to date.\n');
});

test('--check fails when a stop changed without regenerating, and the table follows the stop', (t) => {
  const root = copyGeneratorRoot(t);
  edit(
    join(root, FRAMES),
    '{ offset: 0.15, values: { opacity: num(1) } }',
    '{ offset: 0.2, values: { opacity: num(1) } }',
  );

  const checked = generate(root, '--check');
  assert.equal(checked.status, 1);
  assert.equal(checked.stderr, drift(SETTLE, 'out of date') + drift(CSS[0], 'out of date'));

  assert.equal(generate(root).status, 0);
  const table = readFileSync(join(root, SETTLE), 'utf8');
  assert.ok(table.includes(`'oc-enter-line': [1, 0.2],`), table);
});

test('--check fails on a hand-edited settle fraction', (t) => {
  const root = copyGeneratorRoot(t);
  edit(join(root, SETTLE), `'oc-enter-line': [1, 0.15],`, `'oc-enter-line': [1, 0.2],`);

  const checked = generate(root, '--check');
  assert.equal(checked.status, 1);
  assert.equal(checked.stderr, drift(SETTLE, 'out of date'));
});

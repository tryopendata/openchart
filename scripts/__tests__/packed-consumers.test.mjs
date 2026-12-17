/**
 * Packs the six release packages the way the Release workflow publishes them,
 * installs the tarballs into consumers outside the workspace, and uses them as
 * a Node service, server-rendering apps and type-checked projects would.
 * Faults go into a test's own staging copy, so the built packages are never
 * touched. Needs `bun run build` first; runs offline against installed packages.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { loadedOpenChartPackages, runConsumer, unpackagedFiles } from '../verification/consumers/consumer-run.mjs';
import { installPackedRelease, PackedReleaseError } from '../verification/consumers/install.mjs';
import { packStagedPackages } from '../verification/consumers/pack.mjs';
import { RELEASE_PACKAGES, rewriteForRelease, stagePackages } from '../verification/consumers/stage.mjs';
import { typecheckConsumer } from '../verification/consumers/typecheck.mjs';

const repoRoot = join(import.meta.dirname, '..', '..');
const workflowPath = join(repoRoot, '.github', 'workflows', 'release.yml');
const fontPath = join(repoRoot, 'packages', 'vanilla', 'src', '__test-fixtures__', 'static-png', 'Inter-Regular.ttf');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

const repoManifests = RELEASE_PACKAGES.map((dir) => readJson(join(repoRoot, 'packages', dir, 'package.json')));
const releaseVersion = repoManifests[0].version;
const ALL_PACKAGES = RELEASE_PACKAGES.map((dir) => `openchart-${dir}`).sort();

// Pre-existing defect, recorded rather than hidden: the engine's declarations import
// types from d3-shape and d3-scale, but the package depends on neither @types package,
// so any consumer type-checking without skipLibCheck sees these two errors. Remove
// them from this list when the engine declares the type packages it uses.
const ENGINE_D3_DECLARATION_GAPS = ['d3-shape', 'd3-scale'].map(
  (module) =>
    `node_modules/@opendata-ai/openchart-engine/dist/index.d.ts TS7016: Could not find a declaration file for module '${module}'. 'node_modules/${module}/src/index.js' implicitly has an 'any' type.\n  Try \`npm i --save-dev @types/${module}\` if it exists or add a new declaration (.d.ts) file containing \`declare module '${module}';\``,
);

/** A work directory outside the repository, so no ancestor node_modules can reach the workspace. */
function makeWorkRoot() {
  return realpathSync(mkdtempSync(join(tmpdir(), 'openchart-packed-')));
}

/** Stages, rewrites and packs the release; `injectFault` edits the rewritten staging tree before packing. */
function packRelease(workRoot, injectFault = () => {}) {
  const stageRoot = join(workRoot, 'stage');
  stagePackages(repoRoot, stageRoot);
  rewriteForRelease(stageRoot, workflowPath);
  injectFault(stageRoot);
  return packStagedPackages(stageRoot, join(workRoot, 'tarballs'));
}

/** The manifest npm should publish: the workspace one with each `workspace:*` pinned to that sibling's version. */
function publishedManifest(manifest) {
  const versions = new Map(repoManifests.map((sibling) => [sibling.name, sibling.version]));
  const published = structuredClone(manifest);
  for (const field of ['dependencies', 'peerDependencies', 'devDependencies']) {
    for (const [name, spec] of Object.entries(published[field] ?? {})) {
      if (spec === 'workspace:*') published[field][name] = versions.get(name);
    }
  }
  return published;
}

/** The file Node's ESM resolver picks for an export-map value: the `import` or `default` condition. */
function nodeImportTarget(value) {
  if (typeof value === 'string') return value;
  return nodeImportTarget(value.import ?? value.default);
}

describe('packed release consumers', () => {
  let workRoot;
  let packed;
  let bare;
  let complete;

  before(() => {
    workRoot = makeWorkRoot();
    packed = packRelease(workRoot);
    bare = join(workRoot, 'bare-consumer');
    installPackedRelease(packed, bare, { repoRoot, optionalPeers: false });
    complete = join(workRoot, 'complete-consumer');
    installPackedRelease(packed, complete, {
      repoRoot,
      optionalPeers: true,
      consumerPackages: ['@types/react', '@types/react-dom'],
    });
  });

  after(() => rmSync(workRoot, { recursive: true, force: true }));

  test('the release rewrite pins each sibling to the packed version and leaves the rest of the manifest alone', () => {
    assert.deepEqual(
      packed.map(({ name, version }) => [name, version]),
      repoManifests.map(({ name }) => [name, releaseVersion]),
    );
    for (const manifest of repoManifests) {
      const installed = readJson(join(bare, 'node_modules', manifest.name, 'package.json'));
      assert.deepEqual(installed, publishedManifest(manifest), `${manifest.name} packed manifest`);
    }
  });

  test('every export entry resolves to its file inside the installed tarball', () => {
    const expected = {};
    for (const manifest of repoManifests) {
      for (const [subpath, value] of Object.entries(manifest.exports)) {
        const specifier = `${manifest.name}${subpath.slice(1)}`;
        expected[specifier] = join(bare, 'node_modules', manifest.name, nodeImportTarget(value));
      }
    }
    const { result } = runConsumer(bare, 'resolve-entries.mjs', { args: [Object.keys(expected)] });
    assert.deepEqual(result, expected);
  });

  test('a Node service validates, compiles and renders static SVG through the packed entries', () => {
    const { result, loadedFiles } = runConsumer(bare, 'headless-static.mjs');
    assert.deepEqual(result, {
      valid: true,
      formatted: '1,234,567',
      compiledBars: ['North', 'South', 'West'],
      viewBox: '0 0 480 300',
      hasTitle: true,
      lineSeries: ['North', 'South'],
      stepSeries: ['North'],
      sequenceBinding: 'object',
    });
    assert.deepEqual(loadedOpenChartPackages(loadedFiles, bare), ['openchart-core', 'openchart-engine', 'openchart-vanilla']);
    assert.deepEqual(unpackagedFiles(loadedFiles, bare), []);
  });

  test("OpenStudio's automatic-height caller keeps facetMinHeight and legendGap from the engine root", () => {
    const types = typecheckConsumer(bare, 'automatic-height.mts', { resolution: 'nodenext', dom: false });
    assert.deepEqual(types.diagnostics, ENGINE_D3_DECLARATION_GAPS);
    assert.deepEqual(types.unpackagedFiles, []);
    const { result, loadedFiles } = runConsumer(bare, 'automatic-height.mts');
    // 467 is the v9 automatic height for this chart at 680px; a change here changes
    // the height of OpenStudio's width-only exports.
    assert.deepEqual(result, { facetMinHeight: 300, legendGap: [0, 8], facetPanels: 4, automaticHeight: 467 });
    assert.deepEqual(unpackagedFiles(loadedFiles, bare), []);
  });

  test('each framework adapter server-renders its Chart from the packed tarballs', () => {
    const { result, loadedFiles } = runConsumer(bare, 'framework-render.mjs', { svelte: true });
    assert.deepEqual(result, {
      react: '<div class="oc-chart-root"></div>',
      vue: '<div class="oc-chart-root" style=""></div>',
      svelte: '<!--[--><div class="oc-chart-root"></div><!--]-->',
    });
    assert.deepEqual(loadedOpenChartPackages(loadedFiles, bare), ALL_PACKAGES);
    assert.deepEqual(unpackagedFiles(loadedFiles, bare), []);
  });

  test('framework and optional-subpath type imports check against the packed declarations', () => {
    const types = typecheckConsumer(complete, 'framework-types.mts', { resolution: 'bundler', dom: true });
    assert.deepEqual(types.diagnostics, ENGINE_D3_DECLARATION_GAPS);
    assert.deepEqual(types.unpackagedFiles, []);
    const packagesRead = new Set(types.declarations.map((file) => file.split('/')[2]));
    assert.deepEqual([...packagesRead].sort(), ALL_PACKAGES);
  });

  test('optional peers are loaded only by the subpaths that need them', () => {
    const { result, loadedFiles } = runConsumer(bare, 'optional-peers-absent.mjs', { args: [fontPath] });
    assert.deepEqual(result, {
      loaded: {
        '@opendata-ai/openchart-vanilla': true,
        '@opendata-ai/openchart-vanilla/static': true,
        '@opendata-ai/openchart-vanilla/sequence': true,
        '@opendata-ai/openchart-vanilla/story': true,
        '@opendata-ai/openchart-vanilla/gif': true,
        '@opendata-ai/openchart-vanilla/static-png': true,
      },
      png: {
        name: 'StaticFontError',
        message: 'Font "(dependencies)": Cannot load optional peer "bidi-js". Install it with: npm install bidi-js.',
      },
      graph3d: { name: 'Error', code: 'ERR_MODULE_NOT_FOUND', missing: '3d-force-graph' },
    });
    assert.deepEqual(unpackagedFiles(loadedFiles, bare), []);
  });

  test('static PNG output renders once the optional peers are installed', () => {
    const { result, loadedFiles } = runConsumer(complete, 'static-png.mjs', { args: [fontPath] });
    assert.deepEqual(result, { signature: '89504e470d0a1a0a', chunk: 'IHDR', width: 600, height: 400 });
    assert.deepEqual(unpackagedFiles(loadedFiles, complete), []);
  });
});

describe('packed release faults', () => {
  test('a tarball missing an export target is refused at install', (t) => {
    const workRoot = makeWorkRoot();
    t.after(() => rmSync(workRoot, { recursive: true, force: true }));
    const packed = packRelease(workRoot, (stageRoot) =>
      rmSync(join(stageRoot, 'packages', 'vanilla', 'dist', 'static.js')),
    );
    assert.throws(
      () => installPackedRelease(packed, join(workRoot, 'consumer'), { repoRoot, optionalPeers: false }),
      (error) => {
        assert.ok(error instanceof PackedReleaseError, error.stack);
        assert.deepEqual(error.problems, [
          '@opendata-ai/openchart-vanilla ./static (import) -> ./dist/static.js is not in the tarball',
        ]);
        return true;
      },
    );
  });

  test('a stale sibling version is refused at install', (t) => {
    const workRoot = makeWorkRoot();
    t.after(() => rmSync(workRoot, { recursive: true, force: true }));
    const packed = packRelease(workRoot, (stageRoot) => {
      const enginePath = join(stageRoot, 'packages', 'engine', 'package.json');
      writeFileSync(enginePath, JSON.stringify({ ...readJson(enginePath), version: '9.0.0' }, null, 2));
    });
    assert.throws(
      () => installPackedRelease(packed, join(workRoot, 'consumer'), { repoRoot, optionalPeers: false }),
      (error) => {
        assert.ok(error instanceof PackedReleaseError, error.stack);
        assert.deepEqual(
          error.problems,
          ['vanilla', 'react', 'vue', 'svelte'].map(
            (dir) =>
              `@opendata-ai/openchart-${dir} dependencies pins @opendata-ai/openchart-engine@${releaseVersion}, but the packed @opendata-ai/openchart-engine is 9.0.0`,
          ),
        );
        return true;
      },
    );
  });
});

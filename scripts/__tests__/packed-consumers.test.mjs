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
import { checkGuide, checkReactGuide } from '../verification/consumers/guide.mjs';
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
      consumerPackages: ['@types/react', '@types/react-dom', '@types/geojson'],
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

  test('the v10 guide examples typecheck and run against the installed tarballs', async () => {
    await checkGuide(complete, join(repoRoot, 'docs/migrating-v10.md'));
  });

  test('React reference examples typecheck against installed declarations', () => {
    checkReactGuide(complete, join(repoRoot, 'docs/reference/react.md'));
    checkReactGuide(complete, join(repoRoot, 'llms.txt'));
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

  test('each retired root binding fails by name in the packed renderer and framework entries', () => {
    const approvals = readJson(join(repoRoot, 'scripts/verification/api/approved-changes.json'));
    const imports = approvals.changes.flatMap(({ change }) => {
      const match = /^- (@opendata-ai\/openchart-\w+) value (\w+)(?: <- core)?$/.exec(change);
      return match ? [[match[1], match[2]]] : [];
    });
    assert.ok(imports.some(([pkg, name]) => pkg.endsWith('-core') && name === 'TICK_LABEL_OFFSET'));
    assert.ok(imports.some(([pkg, name]) => pkg.endsWith('-engine') && name === 'refreshConnector'));
    const { result, loadedFiles } = runConsumer(bare, 'retired-imports.mjs', { args: [imports], svelte: true });
    assert.deepEqual(result, imports);
    assert.deepEqual(unpackagedFiles(loadedFiles, bare), []);
  });

  test('published plot, annotation and map geometry agree with the rendered figure', () => {
    const fixture = 'public-geometry.mts';
    const types = typecheckConsumer(bare, fixture, { resolution: 'nodenext', dom: false });
    assert.deepEqual(types.diagnostics, []);
    assert.deepEqual(types.unpackagedFiles, []);
    const inputs = readJson(join(repoRoot, 'scripts/verification/inputs.json'));
    const map = {
      ...inputs.find(row => row.id === 'maps/choropleth-basic').spec,
      lines: {
        data: [{ from: '01', to: '02' }],
        feature: { field: 'from', type: 'nominal' },
        feature2: { field: 'to', type: 'nominal' },
        arrow: true,
      },
    };
    const { result, loadedFiles } = runConsumer(bare, fixture, { args: [map] });
    assert.deepEqual(unpackagedFiles(loadedFiles, bare), []);
    const { plot: [x, y, width, height], original, moved, centerline, outline } = result;
    assert.ok(Math.abs(original.x - (x + width / 2)) < 1e-9);
    assert.ok(Math.abs(original.y - (y + height / 2)) < 1e-9);
    assert.deepEqual(moved, { ...original, x: original.x + 12, y: original.y + 15 });
    assert.match(centerline, /^M [0-9.]+ [0-9.]+ C (?:[0-9.]+ ){5}[0-9.]+$/);
    assert.match(outline, /^M .* Z$/);
    assert.ok(result.svg.includes(`d="${outline}"`));
  });

  test('a Node service validates, compiles and renders static SVG through the packed entries', () => {
    const { result, loadedFiles } = runConsumer(bare, 'headless-static.mjs');
    assert.deepEqual(result, {
      generated: {
        mark: 'bar',
        chrome: { title: 'Packed release check' },
        data: {
          values: [
            { region: 'North', value: 1250 },
            { region: 'South', value: 830 },
            { region: 'West', value: 410 },
          ],
        },
        encoding: {
          x: { field: 'region', type: 'nominal' },
          y: { field: 'value', type: 'quantitative' },
        },
      },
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
    assert.deepEqual(types.diagnostics, []);
    assert.deepEqual(types.unpackagedFiles, []);
    const { result, loadedFiles } = runConsumer(bare, 'automatic-height.mts');
    // The engine grows this grid only to its 100px panel minimum (the last row's
    // axis band is the bottom margin, not a second reservation), so the caller's
    // two passes settle at the same height for 12px and 13px ticks.
    assert.deepEqual(result, {
      facetMinHeight: 300,
      legendGap: [0, 8],
      facetPanels: 4,
      automaticHeight: 492.5,
      heightWithV9Ticks: 492.5,
    });
    assert.deepEqual(unpackagedFiles(loadedFiles, bare), []);
  });

  test('adapter registrations compose, clear and dispose in the installed engine', () => {
    const { result, loadedFiles } = runConsumer(complete, 'renderer-contract.mjs', {
      svelte: true,
    });
    const original = ['A: 1', 'B: 3', 'C: 4'];
    const newer = ['newer', 'newer', 'newer'];
    assert.deepEqual(result, [newer, newer, original, ['current', 'current', 'current'], original]);
    assert.deepEqual(unpackagedFiles(loadedFiles, complete), []);
  });

  test('each framework adapter server-renders its Chart from the packed tarballs', () => {
    const { result, loadedFiles } = runConsumer(bare, 'framework-render.mjs', { svelte: true });
    assert.deepEqual(result, {
      paint: Array(3).fill({ active: ['#112233'], restored: ['#2278ae'] }),
      react: '<div class="oc-chart-root"></div>',
      vue: '<div class="oc-chart-root" style=""></div>',
      svelte: '<!--[--><div class="oc-chart-root"></div><!--]-->',
    });
    assert.deepEqual(loadedOpenChartPackages(loadedFiles, bare), ALL_PACKAGES);
    assert.deepEqual(unpackagedFiles(loadedFiles, bare), []);
  });

  test('authored inputs and guard narrowing survive declaration bundling', () => {
    const types = typecheckConsumer(complete, 'authored-inputs.mts', {
      resolution: 'nodenext',
      dom: true,
    });
    assert.deepEqual(types.diagnostics, []);
    assert.deepEqual(types.unpackagedFiles, []);
  });

  test('framework and optional-subpath type imports check against the packed declarations', () => {
    const types = typecheckConsumer(complete, 'framework-types.mts', { resolution: 'bundler', dom: true });
    assert.deepEqual(types.diagnostics, []);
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

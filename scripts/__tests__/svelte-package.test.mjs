/**
 * The Svelte package as the release publishes it: svelte-package copies everything
 * under src into dist, test files and harness components included, so the published
 * file list has to hold the public build and nothing else. Also guards the package's
 * typecheck, because svelte-check exits 0 when TypeScript crashes on a file and drops
 * that file's diagnostics. Needs `bun run build` first; runs offline.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { packStagedPackages } from '../verification/consumers/pack.mjs';
import { missingEntryTargets } from '../verification/consumers/packed-files.mjs';
import { rewriteForRelease, stagePackages } from '../verification/consumers/stage.mjs';

const repoRoot = join(import.meta.dirname, '..', '..');
const svelteRoot = join(repoRoot, 'packages', 'svelte');
const workflowPath = join(repoRoot, '.github', 'workflows', 'release.yml');

/** Every file under root, as forward-slash paths relative to it. */
function listFiles(root) {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'));
}

/**
 * The files a consumer needs, worked out from the sources rather than from the build:
 * each component and module outside the tests with its declaration and map, the
 * stylesheet the build copies from core, the README and the manifest.
 */
function expectedPublishedFiles() {
  const published = ['package.json', 'README.md', 'dist/styles.css'];
  if (existsSync(join(repoRoot, 'packages', 'core', 'dist', 'styles.css.map'))) published.push('dist/styles.css.map');
  for (const source of listFiles(join(svelteRoot, 'src'))) {
    if (source.startsWith('__tests__/') || /\.test\.ts$/.test(source)) continue;
    if (source.endsWith('.svelte')) {
      published.push(`dist/${source}`, `dist/${source}.d.ts`, `dist/${source}.d.ts.map`);
    } else if (source.endsWith('.ts')) {
      const stem = source.slice(0, -'.ts'.length);
      published.push(`dist/${stem}.js`, `dist/${stem}.d.ts`, `dist/${stem}.d.ts.map`);
    } else {
      assert.fail(`src/${source} is neither a component nor a module; decide whether it ships`);
    }
  }
  return published.sort();
}

describe('the packed Svelte package', () => {
  let workRoot;
  let extracted;

  before(() => {
    workRoot = realpathSync(mkdtempSync(join(tmpdir(), 'openchart-svelte-pack-')));
    const stageRoot = join(workRoot, 'stage');
    stagePackages(repoRoot, stageRoot);
    rewriteForRelease(stageRoot, workflowPath);
    const svelte = packStagedPackages(stageRoot, join(workRoot, 'tarballs')).find((record) => record.dir === 'svelte');
    extracted = join(workRoot, 'extracted');
    mkdirSync(extracted);
    const untar = spawnSync('tar', ['-xzf', svelte.tarball, '-C', extracted], { encoding: 'utf8' });
    assert.equal(untar.status, 0, `tar could not extract ${svelte.tarball}:\n${untar.stderr}`);
  });

  after(() => rmSync(workRoot, { recursive: true, force: true }));

  test('holds the public build of every source module and no test files or harnesses', () => {
    assert.deepEqual(listFiles(join(extracted, 'package')).sort(), expectedPublishedFiles());
  });

  test('contains every file its manifest points consumers at', () => {
    const manifest = JSON.parse(readFileSync(join(extracted, 'package', 'package.json'), 'utf8'));
    assert.deepEqual(missingEntryTargets(manifest, listFiles(join(extracted, 'package'))), []);
  });
});

test('svelte-check checks every file in the package without an internal TypeScript crash', () => {
  const require = createRequire(join(svelteRoot, 'package.json'));
  const manifestPath = require.resolve('svelte-check/package.json');
  const bin = join(dirname(manifestPath), JSON.parse(readFileSync(manifestPath, 'utf8')).bin);
  const run = spawnSync(process.execPath, [bin, '--tsconfig', './tsconfig.json', '--output', 'machine'], {
    cwd: svelteRoot,
    encoding: 'utf8',
  });
  assert.equal(run.stderr, '', 'svelte-check wrote to stderr; a TypeScript crash there hides that file');
  assert.equal(run.status, 0, run.stdout);
  assert.match(run.stdout.trim().split('\n').at(-1), / COMPLETED \d+ FILES 0 ERRORS 0 WARNINGS 0 FILES_WITH_PROBLEMS$/);
});

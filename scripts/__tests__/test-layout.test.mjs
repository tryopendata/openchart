/**
 * Keeps the test tree navigable: every folder that holds tests is in docs/test-map.md and every
 * listed folder holds tests, each test file is run by exactly one runner (as the runner's own CLI
 * lists it) and the one its folder and name call for, no file is over the size cap, names are
 * unique within a package, and no sidecars remain.
 */

import assert from 'node:assert/strict';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  checkTestLayout,
  discoverRunners,
  expectedRunner,
  listTestTree,
  MAX_TEST_LINES,
  mappedFolders,
  mappedRunners,
  playwrightFiles,
} from '../test-layout.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** A map page listing these folders and runners. */
const mapOf = (folders, runners = []) =>
  [
    '# Test map',
    '',
    'Prose that mentions `packages/core/src/ignored` in passing.',
    '',
    '## Runners',
    '',
    '| Runner | Command |',
    '| --- | --- |',
    ...runners.map((name) => `| \`${name}\` | \`run\` |`),
    '',
    '## Find tests by feature',
    '',
    '| Feature | Unit |',
    '| --- | --- |',
    '| Legends | `packages/engine/src/legend/__tests__` |',
    '| `packages/feature-code-span` | first cell outside "Every folder" |',
    '',
    '## Every folder',
    '',
    '### packages/core',
    '',
    '| Folder | Covers |',
    '| --- | --- |',
    ...folders.map((folder) => `| \`${folder}\` | What it covers. |`),
    '',
  ].join('\n');

/**
 * Checks `tests` as the runners their folders and names call for would find them, against a map of
 * their folders and those runners, plus any overrides.
 */
const check = (tests, overrides = {}) => {
  const discovered = overrides.discovered ?? tests.map(({ path }) => ({ path, runner: expectedRunner(path) }));
  const folders = [...new Set(tests.map((file) => dirname(file.path)))];
  const runners = [...new Set(discovered.map((listed) => listed.runner))];
  return checkTestLayout({ tests, map: mapOf(folders, runners), discovered, ...overrides });
};

const file = (path, lines = 40) => ({ path, lines });

describe('reading docs/test-map.md', () => {
  test('folders come from the first cell of rows under "Every folder" only', () => {
    const page = mapOf(['packages/core/src/colors/__tests__', 'packages/core/src/theme/__tests__/'], ['core']);
    assert.deepEqual(mappedFolders(page), [
      'packages/core/src/colors/__tests__',
      'packages/core/src/theme/__tests__',
    ]);
  });

  test('runners come from the first cell of rows under "Runners" only', () => {
    assert.deepEqual(mappedRunners(mapOf(['packages/core/src'], ['core', 'site unit'])), ['core', 'site unit']);
  });
});

describe('checkTestLayout', () => {
  const tests = [file('packages/core/src/colors/__tests__/palettes.test.ts')];

  test('passes a tree whose folders and runner are mapped and whose files are small and named once', () => {
    assert.deepEqual(check(tests), []);
  });

  test('names a test folder the map leaves out, a listed folder with no tests and a folder listed twice', () => {
    const map = mapOf(
      ['packages/core/src/colors/__tests__', 'packages/core/src/gone/__tests__', 'packages/core/src/colors/__tests__'],
      ['core'],
    );
    assert.deepEqual(check([...tests, file('packages/core/src/theme/__tests__/presets.test.ts')], { map }), [
      'packages/core/src/colors/__tests__ is listed twice in docs/test-map.md under "Every folder"',
      'packages/core/src/theme/__tests__ holds tests but is not in docs/test-map.md',
      'packages/core/src/gone/__tests__ is in docs/test-map.md but holds no tests',
    ]);
  });

  test('names a runner missing from the map and one the map lists that runs no tests', () => {
    const map = mapOf(['packages/core/src/colors/__tests__'], ['vitest core']);
    assert.deepEqual(check(tests, { map }), [
      'runner core runs tests but is missing from docs/test-map.md',
      'runner vitest core is in docs/test-map.md but runs no tests',
    ]);
  });

  test(`lets a file of exactly ${MAX_TEST_LINES} lines through and names test and support files over it`, () => {
    const support = [
      file('packages/core/src/colors/__tests__/palettes.test-support.ts', MAX_TEST_LINES),
      file('packages/core/src/colors/__tests__/contrast.test-support.ts', MAX_TEST_LINES + 1),
    ];
    const atCap = [file('packages/core/src/colors/__tests__/palettes.test.ts', MAX_TEST_LINES)];
    const overCap = [...atCap, file('packages/core/src/colors/__tests__/contrast.test.ts', MAX_TEST_LINES + 1)];
    assert.deepEqual(check(atCap), []);
    assert.deepEqual(check(overCap, { support }), [
      `packages/core/src/colors/__tests__/contrast.test-support.ts has ${MAX_TEST_LINES + 1} lines; split it by behavior to ${MAX_TEST_LINES} or fewer`,
      `packages/core/src/colors/__tests__/contrast.test.ts has ${MAX_TEST_LINES + 1} lines; split it by behavior to ${MAX_TEST_LINES} or fewer`,
    ]);
  });

  describe('names within a package', () => {
    const twice = [
      file('packages/core/src/layout/__tests__/compute.test.ts'),
      file('packages/core/src/theme/__tests__/compute.test.ts'),
    ];
    const clash =
      'compute.test.ts is used twice in packages/core: packages/core/src/layout/__tests__/compute.test.ts and packages/core/src/theme/__tests__/compute.test.ts';

    test('names a basename used twice in one package', () => {
      assert.deepEqual(check(twice), [clash]);
    });

    test('still names it when only one copy is named for a module beside its folder', () => {
      assert.deepEqual(check(twice, { sources: new Set(['packages/core/src/layout/compute.ts']) }), [clash]);
    });

    test('lets it repeat when each copy is named for a module beside its __tests__ folder', () => {
      const sources = new Set(['packages/core/src/layout/compute.ts', 'packages/core/src/theme/compute.ts']);
      assert.deepEqual(check(twice, { sources }), []);
    });

    test('lets it repeat when each copy sits directly beside its module, with any runner suffix', () => {
      const beside = [file('packages/core/src/graph/shell.node.test.ts'), file('packages/core/src/race/shell.node.test.ts')];
      const sources = new Set(['packages/core/src/graph/shell.ts', 'packages/core/src/race/shell.tsx']);
      assert.deepEqual(check(beside, { sources }), []);
      assert.deepEqual(check(beside, { sources: new Set(['packages/core/src/graph/shell.ts']) }), [
        'shell.node.test.ts is used twice in packages/core: packages/core/src/graph/shell.node.test.ts and packages/core/src/race/shell.node.test.ts',
      ]);
    });

    test('a module in another folder does not count as beside', () => {
      const sources = new Set(['packages/core/src/compute.ts', 'packages/core/src/layout/__tests__/compute.ts']);
      assert.deepEqual(check(twice, { sources }), [clash]);
    });

    test('lets two packages use the same basename', () => {
      const across = [
        file('packages/core/src/colors/__tests__/compute.test.ts'),
        file('packages/engine/src/legend/__tests__/compute.test.ts'),
      ];
      assert.deepEqual(check(across), []);
    });
  });

  test('names sidecars named for when their cases were found, and accepts near misses', () => {
    const folder = 'packages/core/src/colors/__tests__';
    const sidecars = ['map-regressions.test.ts', 'map-regression.test.ts', 'map-review.test.ts', 'regressions.test.ts'];
    const accepted = ['regression-line.test.ts', 'preview.test.ts', 'reviewer.test.ts', 'map-regressions-fit.test.ts'];
    const files = [...sidecars, ...accepted].map((name) => file(`${folder}/${name}`));
    assert.deepEqual(
      check(files),
      [...sidecars]
        .sort()
        .map((name) => `${folder}/${name} is a sidecar; fold its cases into the feature's own test file`),
    );
  });

  test('names a support file in a folder that holds no tests', () => {
    const support = [
      file('packages/core/src/colors/__tests__/palettes.test-support.ts'),
      file('packages/core/src/colors/palettes.test-support.ts'),
    ];
    assert.deepEqual(check(tests, { support }), [
      'packages/core/src/colors/palettes.test-support.ts is not beside the tests that use it',
    ]);
  });

  test('names a test no runner lists, one two runners list, one in the wrong runner and one outside the tree', () => {
    const files = [
      file('packages/vanilla/src/__tests__/mount.test.ts'),
      file('packages/vanilla/src/__tests__/static.node.test.ts'),
      file('packages/vanilla/src/__tests__/site-contract.test.ts'),
      file('packages/vanilla/src/__tests__/export.test.ts'),
    ];
    const listed = [
      { path: 'packages/vanilla/src/__tests__/mount.test.ts', runner: 'vanilla' },
      { path: 'packages/vanilla/src/__tests__/static.node.test.ts', runner: 'vanilla-node' },
      { path: 'packages/vanilla/src/__tests__/static.node.test.ts', runner: 'vanilla' },
      { path: 'packages/vanilla/src/__tests__/site-contract.test.ts', runner: 'vanilla' },
      { path: 'packages/svelte/.svelte-kit/output/mount.test.ts', runner: 'svelte' },
    ];
    assert.deepEqual(check(files, { discovered: listed }), [
      'packages/svelte/.svelte-kit/output/mount.test.ts is run by svelte but is not in the test tree',
      'packages/vanilla/src/__tests__/export.test.ts is not run by any runner',
      'packages/vanilla/src/__tests__/site-contract.test.ts is run by vanilla, but its folder and name place it in vanilla-node',
      'packages/vanilla/src/__tests__/static.node.test.ts is run by vanilla and vanilla-node',
    ]);
  });

  test('counts a file listed once per project, or per case, as run once', () => {
    const files = [file('e2e/invariants/known-bugs.spec.ts')];
    const listed = ['playwright invariants', 'playwright invariants', 'playwright invariants'].map((runner) => ({
      path: files[0].path,
      runner,
    }));
    assert.deepEqual(check(files, { discovered: listed }), []);
  });
});

describe('expectedRunner', () => {
  test('places each test by its folder and name, and places none outside the runners', () => {
    const placed = {
      'packages/core/src/colors/__tests__/palettes.test.ts': 'core',
      'packages/engine/src/legend/__tests__/size.test.ts': 'engine',
      'packages/vanilla/src/__tests__/mount.test.ts': 'vanilla',
      'packages/vanilla/src/graph/shell.test.ts': 'vanilla',
      'packages/vanilla/src/__tests__/static.node.test.ts': 'vanilla-node',
      'packages/vanilla/src/__tests__/site-contract.test.ts': 'vanilla-node',
      'packages/vanilla/src/sequence/__tests__/site-contract.test.ts': 'vanilla',
      'packages/vanilla/src/__tests__/static.dist.test.ts': 'vanilla-static',
      'packages/react/src/__tests__/Chart.test.tsx': 'react',
      'examples/.ladle/components.test.ts': 'examples',
      'scripts/__tests__/test-layout.test.mjs': 'scripts',
      'e2e/invariants/nested/known-bugs.spec.ts': 'playwright invariants',
      'e2e/stray.spec.ts': undefined,
      'site/src/scripts/playground/stage.test.ts': 'site unit',
      'site/tests/build-site.test.ts': 'site build',
      'site/tests/deploy.test.mjs': 'site deploy',
      'site/e2e/landing/hero.spec.ts': 'site browser',
      'site/scripts/e2e-shards.test.mjs': undefined,
      'tools/check.test.ts': undefined,
    };
    const paths = Object.keys(placed);
    assert.deepEqual(Object.fromEntries(paths.map((path) => [path, expectedRunner(path)])), placed);
  });
});

describe('listTestTree', () => {
  const root = mkdtempSync(join(tmpdir(), 'test-layout-'));
  after(() => rmSync(root, { recursive: true, force: true }));
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const lines = (count) => `${Array.from({ length: count }, (_, i) => `line ${i}`).join('\n')}\n\n`;
  write('packages/core/src/colors/__tests__/palettes.test.ts', lines(MAX_TEST_LINES));
  write('packages/core/src/colors/__tests__/palettes.test-support.ts', lines(3));
  write('packages/core/src/colors/palettes.ts', lines(1));
  write('examples/.ladle/components.test.ts', lines(2));
  write('site/e2e/landing.spec.ts', lines(5));
  write('scripts/__tests__/layout.test.mjs', lines(1));
  for (const skipped of [
    'node_modules/pkg/index.test.ts',
    'packages/core/dist/index.test.ts',
    'site/dist/index.test.ts',
    'site/coverage/index.test.ts',
    'site/test-results/index.spec.ts',
    'site/playwright-report/index.spec.ts',
    'examples/build/index.test.ts',
    'examples/tmp/index.test.ts',
    '.claude/worktrees/copy/packages/core/src/index.test.ts',
    '.site-probe-1/src/index.test.ts',
    'site/.astro/index.test.ts',
  ]) {
    write(skipped, lines(1));
  }

  test('lists tests and support files with their line counts, skipping output, caches and copies', () => {
    const tree = listTestTree(root);
    assert.deepEqual(
      [...tree.tests].sort((a, b) => a.path.localeCompare(b.path)),
      [
        file('examples/.ladle/components.test.ts', 2),
        file('packages/core/src/colors/__tests__/palettes.test.ts', MAX_TEST_LINES),
        file('scripts/__tests__/layout.test.mjs', 1),
        file('site/e2e/landing.spec.ts', 5),
      ],
    );
    assert.deepEqual(tree.support, [file('packages/core/src/colors/__tests__/palettes.test-support.ts', 3)]);
    assert.deepEqual([...tree.sources], ['packages/core/src/colors/palettes.ts']);
  });
});

test('site discovery lists only sharded specs and leaves an existing Playwright report intact', async (t) => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'test-shards-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const site = join(root, 'site');
  mkdirSync(join(site, 'e2e/nested'), { recursive: true });
  mkdirSync(join(site, 'scripts'));
  for (const file of ['playwright.config.ts', 'scripts/e2e-shards.mjs']) {
    copyFileSync(join(ROOT, 'site', file), join(site, file));
  }
  symlinkSync(join(ROOT, 'site/node_modules'), join(site, 'node_modules'), 'junction');
  writeFileSync(join(site, 'e2e/shard-timings.json'), '{}');
  for (const path of ['listed.spec.ts', 'nested/unlisted.spec.ts']) {
    writeFileSync(join(site, 'e2e', path), "import { test } from '@playwright/test'; test('example', () => {});");
  }

  const report = join(root, 'report.json');
  writeFileSync(report, 'previous run');
  const previous = process.env.PLAYWRIGHT_JSON_OUTPUT_FILE;
  t.after(() => {
    if (previous === undefined) delete process.env.PLAYWRIGHT_JSON_OUTPUT_FILE;
    else process.env.PLAYWRIGHT_JSON_OUTPUT_FILE = previous;
  });
  process.env.PLAYWRIGHT_JSON_OUTPUT_FILE = report;
  const files = await playwrightFiles(root, 'site');
  assert.deepEqual([...new Set(files.map(({ path }) => path))], ['site/e2e/listed.spec.ts']);
  assert.equal(readFileSync(report, 'utf8'), 'previous run');
});

describe('the repo', () => {
  const tree = listTestTree(ROOT);
  let discovered;
  before(async () => {
    discovered = await discoverRunners(ROOT);
  });

  test('matches docs/test-map.md and what each runner lists, the size cap, unique names and no sidecars', () => {
    const map = readFileSync(join(ROOT, 'docs/test-map.md'), 'utf8');
    assert.deepEqual(checkTestLayout({ ...tree, map, discovered }), []);
  });
});

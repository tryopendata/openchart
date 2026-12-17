/**
 * Keeps the test tree navigable: every folder that holds tests is in docs/test-map.md and every
 * listed folder holds tests, each test file is run by exactly one runner whose config still says
 * so, no file is over the size cap, names are unique within a package, and no sidecars remain.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  checkTestLayout,
  listTestTree,
  MAX_TEST_LINES,
  mappedFolders,
  mappedRunners,
  RUNNERS,
  readConfigs,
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

/** One runner over `packages/core/src`, with config evidence that `configs` satisfies. */
const coreRunner = {
  name: 'core',
  include: ['packages/core/src/**/*.test.ts'],
  evidence: [['packages/core/vitest.config.ts', "include: ['src/**/*.test.ts'],"]],
};
const coreConfig = new Map([
  ['packages/core/vitest.config.ts', "export default {\n  test: {\n    include: ['src/**/*.test.ts'],\n  },\n};\n"],
]);

/** Checks `tests` against a map of their folders and the one core runner, plus any overrides. */
const check = (tests, overrides = {}) =>
  checkTestLayout({
    tests,
    map: mapOf([...new Set(tests.map((file) => dirname(file.path)))], ['core']),
    configs: coreConfig,
    runners: [coreRunner],
    ...overrides,
  });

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

  test('names a runner missing from the map and one the map lists without the script knowing it', () => {
    const map = mapOf(['packages/core/src/colors/__tests__'], ['vitest core']);
    assert.deepEqual(check(tests, { map }), [
      'runner core is missing from docs/test-map.md',
      'runner vitest core is in docs/test-map.md but not in scripts/test-layout.mjs',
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
      const runners = [{ ...coreRunner, include: ['packages/core/src/**/*.node.test.ts'] }];
      assert.deepEqual(check(beside, { sources, runners }), []);
      assert.deepEqual(check(beside, { sources: new Set(['packages/core/src/graph/shell.ts']), runners }), [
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
      const runners = [{ ...coreRunner, include: ['packages/*/src/**/*.test.ts'] }];
      assert.deepEqual(check(across, { runners }), []);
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

  test('names a test no runner picks up, one two runners pick up and a runner with no tests', () => {
    const runners = [
      coreRunner,
      { ...coreRunner, name: 'core-node', include: ['packages/core/src/**/*.node.test.ts'] },
      { ...coreRunner, name: 'core-dist', include: ['packages/core/src/**/*.dist.test.ts'] },
    ];
    const files = [
      file('packages/core/src/colors/__tests__/palettes.test.ts'),
      file('packages/core/src/colors/__tests__/palettes.node.test.ts'),
      file('packages/core/src/colors/__tests__/palettes.test.tsx'),
    ];
    const map = mapOf(['packages/core/src/colors/__tests__'], ['core', 'core-node', 'core-dist']);
    assert.deepEqual(check(files, { runners, map }), [
      'runner core-dist has no test files',
      'packages/core/src/colors/__tests__/palettes.node.test.ts is run by core and core-node',
      'packages/core/src/colors/__tests__/palettes.test.tsx is not run by any runner in scripts/test-layout.mjs',
    ]);
  });

  test("names a runner whose config no longer has its globs, ignoring the config's whitespace", () => {
    const reflowed = new Map([['packages/core/vitest.config.ts', "test: { include:\n\t['src/**/*.test.ts'], }"]]);
    assert.deepEqual(check(tests, { configs: reflowed }), []);
    const edited = new Map([['packages/core/vitest.config.ts', "test: { include: ['src/**/*.spec.ts'], }"]]);
    assert.deepEqual(check(tests, { configs: edited }), [
      "runner core: packages/core/vitest.config.ts no longer contains include: ['src/**/*.test.ts'],; update RUNNERS in scripts/test-layout.mjs",
    ]);
    assert.deepEqual(check(tests, { configs: new Map() }), [
      'runner core reads packages/core/vitest.config.ts, which is missing',
    ]);
  });
});

describe('RUNNERS', () => {
  const runnerOf = (path) =>
    checkTestLayout({ tests: [file(path)], map: '', runners: RUNNERS }).filter((problem) =>
      problem.startsWith(path),
    );

  // One accepted path per runner, then the near misses that each discovery rule leaves unrun.
  const accepted = [
    'packages/core/src/colors/__tests__/palettes.test.ts',
    'packages/engine/src/legend/__tests__/size.test.ts',
    'packages/vanilla/src/__tests__/mount.test.ts',
    'packages/vanilla/src/__tests__/static.node.test.ts',
    'packages/vanilla/src/__tests__/site-contract.test.ts',
    'packages/vanilla/src/__tests__/static.dist.test.ts',
    'packages/react/src/__tests__/Chart.test.tsx',
    'packages/svelte/src/__tests__/Chart.test.ts',
    'packages/vue/src/__tests__/Chart.test.ts',
    'examples/src/__tests__/dashboard-theme.test.ts',
    'examples/.ladle/components.test.ts',
    'scripts/__tests__/test-layout.test.mjs',
    'e2e/a11y/mixed-trend.spec.ts',
    'e2e/annotation-invariants/notes.spec.ts',
    'e2e/chart-map-design/reader.spec.ts',
    'e2e/gif/gif-export.spec.ts',
    'e2e/invariants/nested/known-bugs.spec.ts',
    'e2e/motion/exits.spec.ts',
    'e2e/perf/canvas-scatter.spec.ts',
    'e2e/visual/stories.spec.ts',
    'e2e/visual/stories-mobile.spec.ts',
    'site/src/scripts/playground/stage.test.ts',
    'site/src/components/landing/vocabulary/VocabularyWall.test.tsx',
    'site/tests/build-site.test.ts',
    'site/tests/deploy.test.mjs',
    'site/e2e/landing.spec.ts',
  ];
  const holes = [
    'packages/core/src/colors/__tests__/palettes.test.tsx',
    'packages/core/src/colors/__tests__/palettes.spec.ts',
    'packages/core/test/palettes.test.ts',
    'packages/vue/src/__tests__/Chart.test.tsx',
    'examples/test/dashboard-theme.test.ts',
    'scripts/__tests__/nested/test-layout.test.mjs',
    'scripts/__tests__/test-layout.test.ts',
    'scripts/test-layout.test.mjs',
    'e2e/stray.spec.ts',
    'e2e/support/settle.spec.ts',
    'e2e/visual/legend.spec.ts',
    'site/tests/build-site.test.tsx',
    'site/tests/deploy.test.js',
    'site/e2e/landing/hero.spec.ts',
    'site/e2e/landing.test.ts',
    'site/scripts/e2e-shards.test.mjs',
  ];

  test('each runner picks up exactly its own files', () => {
    for (const path of accepted) assert.deepEqual(runnerOf(path), [], path);
  });

  test('files that no config discovers are named as holes', () => {
    for (const path of holes) {
      assert.deepEqual(runnerOf(path), [`${path} is not run by any runner in scripts/test-layout.mjs`], path);
    }
  });

  test('every runner is listed once, and every config the evidence quotes exists', () => {
    const names = RUNNERS.map((runner) => runner.name);
    assert.equal(new Set(names).size, names.length);
    assert.deepEqual(
      checkTestLayout({
        tests: accepted.map((path) => file(path)),
        map: mapOf([...new Set(accepted.map((path) => dirname(path)))], names),
        configs: readConfigs(ROOT),
      }),
      [],
    );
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

describe('the repo', () => {
  const tree = listTestTree(ROOT);
  const configs = readConfigs(ROOT);

  test('every runner finds the files it is known to run', () => {
    const anchors = {
      core: 'packages/core/src/theme/__tests__/defaults.test.ts',
      engine: 'packages/engine/src/legend/__tests__/size.test.ts',
      vanilla: 'packages/vanilla/src/__tests__/mount.test.ts',
      'vanilla-node': 'packages/vanilla/src/__tests__/static.node.test.ts',
      'vanilla-static': 'packages/vanilla/src/__tests__/static.dist.test.ts',
      react: 'packages/react/src/__tests__/Chart.test.tsx',
      svelte: 'packages/svelte/src/__tests__/Chart.test.ts',
      vue: 'packages/vue/src/__tests__/Chart.test.ts',
      examples: 'examples/src/__tests__/dashboard-theme.test.ts',
      scripts: 'scripts/__tests__/test-layout.test.mjs',
      'playwright a11y': 'e2e/a11y/mixed-trend.spec.ts',
      'playwright annotation-invariants': 'e2e/annotation-invariants/notes.spec.ts',
      'playwright chart-map-design': 'e2e/chart-map-design/reader.spec.ts',
      'playwright gif': 'e2e/gif/gif-export.spec.ts',
      'playwright invariants': 'e2e/invariants/known-bugs.spec.ts',
      'playwright motion': 'e2e/motion/exits.spec.ts',
      'playwright perf': 'e2e/perf/canvas-scatter.spec.ts',
      'playwright visual': 'e2e/visual/stories-mobile.spec.ts',
      'site unit': 'site/src/scripts/playground/stage.test.ts',
      'site build': 'site/tests/build-site.test.ts',
      'site deploy': 'site/tests/deploy.test.mjs',
      'site browser': 'site/e2e/landing.spec.ts',
    };
    assert.deepEqual(Object.keys(anchors).sort(), RUNNERS.map((runner) => runner.name).sort());
    const found = new Set(tree.tests.map((test) => test.path));
    for (const path of Object.values(anchors)) assert.ok(found.has(path), `${path} is missing from the inventory`);
    assert.ok(tree.tests.length > 1000, `only ${tree.tests.length} test files found`);
  });

  test('matches docs/test-map.md, the runners, the size cap, unique names and no sidecars', () => {
    const map = readFileSync(join(ROOT, 'docs/test-map.md'), 'utf8');
    assert.deepEqual(checkTestLayout({ ...tree, map, configs }), []);
  });
});

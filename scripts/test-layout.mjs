/**
 * The rules behind `docs/test-map.md`: which folders hold tests, which runner runs each test file,
 * the per-file size cap, unique names and where support files sit.
 * `scripts/__tests__/test-layout.test.mjs` applies them to the repo in `bun run test:scripts`.
 *
 * The inventory comes from the filesystem, not git, so the check also runs in a synced copy that
 * has no `.git` or `.claude`, and it sees new tests before they are added.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join, matchesGlob } from 'node:path';

/** The most lines a test or support file may have, so an agent can open one without loading thousands. */
export const MAX_TEST_LINES = 800;

const SOURCE = '[cm]?[jt]sx?';
const TEST_FILE = new RegExp(`\\.(?:test|spec)\\.${SOURCE}$`);
const SUPPORT_FILE = new RegExp(`\\.test-support\\.${SOURCE}$`);
/** A file named for when a case was found rather than what it covers: `*-regressions`, `*-review`. */
const SIDECAR = new RegExp(`(?:^|-)(?:regressions?|review)(?:\\.(?:node|dist))?\\.(?:test|spec)\\.${SOURCE}$`);
/** What a test name adds to the module it covers: `map.node.test.ts` covers `map.ts`. */
const TEST_SUFFIX = new RegExp(`(?:\\.(?:node|dist))?\\.(?:test|spec)\\.${SOURCE}$`);
const MODULE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.mjs', '.js', '.svelte', '.vue', '.astro'];

/** Build output, reports and caches: never tests, even when a copy of a test lands there. */
const SKIPPED_NAMES = new Set(['node_modules', 'dist', 'build', 'coverage', 'test-results', 'playwright-report']);
/** Ignored scratch output at fixed places (see `.gitignore`). */
const SKIPPED_PATHS = new Set([
  'examples/tmp',
  'examples/build-workbench',
  'workbench-test-results',
  'design-baseline-artifacts',
]);
/** Dot folders are tool state, caches or scratch copies (`.claude`, `.site-probe-*`), except these. */
const DOT_FOLDERS_WITH_TESTS = new Set(['.ladle']);

const PLAYWRIGHT_DEFAULT = '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}';
const vitestProject = (config) => ['vitest.config.ts', `'${config}'`];
const playwrightDir = (dir) => ({
  include: [`${dir}/${PLAYWRIGHT_DEFAULT}`],
  evidence: [['playwright.config.ts', `testDir: './${dir}'`]],
});

/**
 * Every runner that discovers test files, by the globs its config uses, written from the repo root.
 * `evidence` quotes each config (whitespace collapsed), so editing a config's globs without updating
 * this list fails the check instead of quietly leaving tests unrun.
 */
export const RUNNERS = [
  ...['core', 'engine', 'svelte', 'vue'].map((name) => ({
    name,
    command: 'bun run test',
    include: [`packages/${name}/src/**/*.test.ts`],
    evidence: [
      [`packages/${name}/vitest.config.ts`, "include: ['src/**/*.test.ts'],"],
      vitestProject('packages/*/vitest.config.ts'),
    ],
  })),
  {
    name: 'react',
    command: 'bun run test',
    include: ['packages/react/src/**/*.test.{ts,tsx}'],
    evidence: [
      ['packages/react/vitest.config.ts', "include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],"],
      vitestProject('packages/*/vitest.config.ts'),
    ],
  },
  {
    name: 'vanilla',
    command: 'bun run test',
    include: ['packages/vanilla/src/**/*.test.ts'],
    exclude: [
      'packages/vanilla/src/**/*.node.test.ts',
      'packages/vanilla/src/**/*.dist.test.ts',
      'packages/vanilla/src/__tests__/site-contract.test.ts',
    ],
    evidence: [
      [
        'packages/vanilla/vitest.config.ts',
        "include: ['src/**/*.test.ts'], exclude: [ 'src/**/*.node.test.ts', 'src/**/*.dist.test.ts', 'src/__tests__/site-contract.test.ts', ],",
      ],
      vitestProject('packages/*/vitest.config.ts'),
    ],
  },
  {
    name: 'vanilla-node',
    command: 'bun run test',
    include: ['packages/vanilla/src/**/*.node.test.ts', 'packages/vanilla/src/__tests__/site-contract.test.ts'],
    evidence: [
      [
        'packages/vanilla/vitest.node.config.ts',
        "include: ['src/**/*.node.test.ts', 'src/__tests__/site-contract.test.ts'],",
      ],
      vitestProject('packages/vanilla/vitest.node.config.ts'),
    ],
  },
  {
    name: 'vanilla-static',
    command: 'bun run build && bun run test:static',
    include: ['packages/vanilla/src/**/*.dist.test.ts'],
    evidence: [
      ['packages/vanilla/vitest.static.config.ts', "include: ['src/**/*.dist.test.ts'],"],
      ['packages/vanilla/package.json', '"test:static": "vitest run --config vitest.static.config.ts"'],
    ],
  },
  {
    name: 'examples',
    command: 'bun run test',
    include: ['examples/src/**/*.test.ts', 'examples/.ladle/**/*.test.ts'],
    evidence: [
      ['examples/vitest.config.ts', "include: ['src/**/*.test.ts', '.ladle/**/*.test.ts'],"],
      vitestProject('examples/vitest.config.ts'),
    ],
  },
  {
    name: 'scripts',
    command: 'bun run test:scripts',
    include: ['scripts/__tests__/*.test.mjs'],
    evidence: [['package.json', '"test:scripts": "node --test scripts/__tests__/*.test.mjs"']],
  },
  { name: 'playwright a11y', command: 'bunx playwright test --project=a11y', ...playwrightDir('e2e/a11y') },
  {
    name: 'playwright annotation-invariants',
    command: 'bunx playwright test --project=annotation-invariants --project=annotation-invariants-webkit',
    ...playwrightDir('e2e/annotation-invariants'),
  },
  {
    name: 'playwright chart-map-design',
    command: 'bunx playwright test --project=chart-map-design --project=chart-map-design-webkit',
    ...playwrightDir('e2e/chart-map-design'),
  },
  { name: 'playwright gif', command: 'bunx playwright test --project=gif', ...playwrightDir('e2e/gif') },
  { name: 'playwright invariants', command: 'bun run test:invariants', ...playwrightDir('e2e/invariants') },
  {
    name: 'playwright motion',
    command: 'bunx playwright test --project=motion --project=motion-webkit',
    ...playwrightDir('e2e/motion'),
  },
  { name: 'playwright perf', command: 'bun run test:perf', ...playwrightDir('e2e/perf') },
  {
    name: 'playwright visual',
    command: 'bun run test:visual',
    include: ['e2e/visual/**/*stories.spec.ts', 'e2e/visual/**/*stories-mobile.spec.ts'],
    evidence: [
      ['playwright.config.ts', "testDir: './e2e/visual', testMatch: /stories\\.spec\\.ts$/,"],
      ['playwright.config.ts', "testDir: './e2e/visual', testMatch: /stories-mobile\\.spec\\.ts$/,"],
    ],
  },
  {
    name: 'site unit',
    command: 'cd site && make test',
    include: ['site/src/**/*.test.{ts,tsx}'],
    evidence: [['site/vitest.config.ts', 'include: ["src/**/*.test.{ts,tsx}"],']],
  },
  {
    name: 'site build',
    command: 'cd site && make build',
    include: ['site/tests/**/*.test.ts'],
    evidence: [['site/vitest.build.config.ts', 'include: ["tests/**/*.test.ts"],']],
  },
  {
    name: 'site deploy',
    command: 'cd site && make deploy-check',
    include: ['site/tests/deploy.test.mjs'],
    evidence: [['site/Makefile', 'node --test tests/deploy.test.mjs']],
  },
  {
    // CI shards by the top-level `.spec.ts` files in site/e2e, so only those run there.
    name: 'site browser',
    command: 'cd site && make e2e',
    include: ['site/e2e/*.spec.ts'],
    evidence: [
      ['site/playwright.config.ts', 'const testDir = "./e2e";'],
      ['site/playwright.config.ts', 'readdirSync(testDir).filter((file) => file.endsWith(".spec.ts"))'],
    ],
  },
];

/** The config files the runner evidence quotes. */
export const runnerConfigs = (runners = RUNNERS) =>
  [...new Set(runners.flatMap((runner) => runner.evidence.map(([file]) => file)))].sort();

/** Reads the first cell of each table row under a `## heading` of a map page, when it is one code span. */
export function tableKeys(page, heading) {
  const keys = [];
  let inSection = false;
  for (const line of page.split('\n')) {
    if (line.startsWith('## ')) inSection = line.slice(3).trim() === heading;
    const match = inSection ? /^\|\s*`([^`]+)`\s*\|/.exec(line) : null;
    if (match) keys.push(match[1].replace(/\/$/, ''));
  }
  return keys;
}

/** The test folders a map page lists under "Every folder". */
export const mappedFolders = (page) => tableKeys(page, 'Every folder');

/** The runners a map page lists under "Runners". */
export const mappedRunners = (page) => tableKeys(page, 'Runners');

const folderOf = (path) => path.slice(0, path.lastIndexOf('/'));
const baseOf = (path) => path.slice(path.lastIndexOf('/') + 1);
const countLines = (text) => text.trimEnd().split('\n').length;
const collapse = (text) => text.replace(/\s+/g, ' ');

/**
 * Lists the test files, the `*.test-support.*` files and every other file under `root`, with line
 * counts for the first two. Skips build output, caches, dot folders other than `.ladle` and ignored
 * scratch output, so generated copies of tests are never counted.
 */
export function listTestTree(root) {
  const tests = [];
  const support = [];
  const sources = new Set();
  const walk = (folder) => {
    for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        const skipped =
          SKIPPED_NAMES.has(entry.name) ||
          SKIPPED_PATHS.has(path) ||
          (entry.name.startsWith('.') && !DOT_FOLDERS_WITH_TESTS.has(entry.name));
        if (!skipped) walk(path);
      } else if (entry.isFile()) {
        const kind = TEST_FILE.test(path) ? tests : SUPPORT_FILE.test(path) ? support : null;
        if (kind) kind.push({ path, lines: countLines(readFileSync(join(root, path), 'utf8')) });
        else sources.add(path);
      }
    }
  };
  walk('');
  return { tests, support, sources };
}

/** Reads each runner config under `root`; a missing file is left out so the check names it. */
export function readConfigs(root, runners = RUNNERS) {
  const configs = new Map();
  for (const file of runnerConfigs(runners)) {
    try {
      configs.set(file, readFileSync(join(root, file), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return configs;
}

/** The package a path belongs to: `packages/<name>`, `site`, `examples` or the root package. */
const unitOf = (path) => {
  const parts = path.split('/');
  if (parts[0] === 'packages') return parts.slice(0, 2).join('/');
  return parts[0] === 'site' || parts[0] === 'examples' ? parts[0] : 'the root package';
};

/** True when a test is named for a module beside it or beside its `__tests__` folder. */
const namedForModuleBeside = (path, sources) => {
  const folder = folderOf(path).replace(/\/__tests__$/, '');
  const stem = baseOf(path).replace(TEST_SUFFIX, '');
  return MODULE_EXTENSIONS.some((extension) => sources.has(`${folder}/${stem}${extension}`));
};

const runnersOf = (path, runners) =>
  runners.filter(
    (runner) =>
      runner.include.some((glob) => matchesGlob(path, glob)) &&
      !(runner.exclude ?? []).some((glob) => matchesGlob(path, glob)),
  );

/** Code-point order, so the order of problems never depends on the machine's locale. */
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byPath = (a, b) => byCodePoint(a.path, b.path);

/**
 * Lists every way the test tree breaks the layout rules, or nothing when it follows them.
 * Test names are unique within each package, except that tests named for a module beside them
 * may repeat, since their folder already says which module they cover.
 */
export function checkTestLayout({
  tests,
  support = [],
  sources = new Set(),
  map,
  configs = new Map(),
  runners = RUNNERS,
}) {
  const problems = [];
  const report = (list, describe) => {
    const seen = new Set();
    for (const key of list) {
      if (seen.has(key)) problems.push(`${key} is listed twice in docs/test-map.md ${describe}`);
      seen.add(key);
    }
    return seen;
  };

  const mapped = report(mappedFolders(map), 'under "Every folder"');
  const folders = new Set(tests.map((file) => folderOf(file.path)));
  for (const folder of [...folders].sort()) {
    if (!mapped.has(folder)) problems.push(`${folder} holds tests but is not in docs/test-map.md`);
  }
  for (const folder of [...mapped].sort()) {
    if (!folders.has(folder)) problems.push(`${folder} is in docs/test-map.md but holds no tests`);
  }

  const listed = report(mappedRunners(map), 'under "Runners"');
  const names = new Set(runners.map((runner) => runner.name));
  for (const name of [...names].sort()) {
    if (!listed.has(name)) problems.push(`runner ${name} is missing from docs/test-map.md`);
  }
  for (const name of [...listed].sort()) {
    if (!names.has(name)) problems.push(`runner ${name} is in docs/test-map.md but not in scripts/test-layout.mjs`);
  }

  for (const runner of runners) {
    const matched = tests.filter((file) => runnersOf(file.path, [runner]).length > 0);
    if (matched.length === 0) problems.push(`runner ${runner.name} has no test files`);
    for (const [file, text] of runner.evidence) {
      const config = configs.get(file);
      if (config === undefined) problems.push(`runner ${runner.name} reads ${file}, which is missing`);
      else if (!collapse(config).includes(collapse(text))) {
        problems.push(`runner ${runner.name}: ${file} no longer contains ${text}; update RUNNERS in scripts/test-layout.mjs`);
      }
    }
  }

  for (const file of [...tests].sort(byPath)) {
    const owners = runnersOf(file.path, runners);
    if (owners.length === 0) problems.push(`${file.path} is not run by any runner in scripts/test-layout.mjs`);
    if (owners.length > 1) {
      problems.push(`${file.path} is run by ${owners.map((runner) => runner.name).join(' and ')}`);
    }
    if (SIDECAR.test(baseOf(file.path))) {
      problems.push(`${file.path} is a sidecar; fold its cases into the feature's own test file`);
    }
  }

  for (const file of [...tests, ...support].sort(byPath)) {
    if (file.lines > MAX_TEST_LINES) {
      problems.push(`${file.path} has ${file.lines} lines; split it by behavior to ${MAX_TEST_LINES} or fewer`);
    }
  }

  for (const file of [...support].sort(byPath)) {
    if (!folders.has(folderOf(file.path))) {
      problems.push(`${file.path} is not beside the tests that use it`);
    }
  }

  const byName = new Map();
  for (const file of tests) {
    const key = `${unitOf(file.path)}\0${baseOf(file.path)}`;
    byName.set(key, [...(byName.get(key) ?? []), file.path]);
  }
  for (const [key, paths] of [...byName].sort(([a], [b]) => byCodePoint(a, b))) {
    const [unit, name] = key.split('\0');
    if (paths.length > 1 && paths.some((path) => !namedForModuleBeside(path, sources))) {
      problems.push(`${name} is used twice in ${unit}: ${paths.sort().join(' and ')}`);
    }
  }
  return problems;
}

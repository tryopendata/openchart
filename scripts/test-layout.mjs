/**
 * The rules behind `docs/test-map.md`: which folders hold tests, which runner runs each test file,
 * the per-file size cap, unique names and where support files sit.
 * `scripts/__tests__/test-layout.test.mjs` applies them to the repo in `bun run test:scripts`.
 *
 * The inventory comes from the filesystem, not git, so the check also runs in a synced copy that
 * has no `.git` or `.claude`, and it sees new tests before they are added. What each runner runs
 * comes from the runners themselves, asked to list their files.
 */

import { execFile } from 'node:child_process';
import { existsSync, globSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { promisify } from 'node:util';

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

/**
 * The runner a test belongs to by its folder and name, as docs/test-map.md lays it out: its
 * package's Vitest project (in vanilla, `*.node` files and `site-contract` run in Node and
 * `*.dist` files against the build), the Playwright projects of its `e2e/<folder>`, `scripts`, or
 * the site's unit, build, deploy and browser runners. Undefined where no runner belongs.
 */
export function expectedRunner(path) {
  const [top, name] = path.split('/');
  if (top === 'packages') {
    if (name !== 'vanilla') return name;
    if (path.endsWith('.dist.test.ts')) return 'vanilla-static';
    const node = path.endsWith('.node.test.ts') || path === 'packages/vanilla/src/__tests__/site-contract.test.ts';
    return node ? 'vanilla-node' : 'vanilla';
  }
  if (top === 'e2e') return path.split('/').length > 2 ? `playwright ${name}` : undefined;
  if (top === 'examples' || top === 'scripts') return top;
  if (top !== 'site') return undefined;
  if (name === 'tests') return path.endsWith('.mjs') ? 'site deploy' : 'site build';
  return { src: 'site unit', e2e: 'site browser' }[name];
}

const execute = promisify(execFile);

/** Runs a command in `root/cwd`, naming it and its output when it fails. */
async function run(root, cwd, command, args, env = process.env) {
  try {
    return (await execute(command, args, { cwd: join(root, cwd), env, maxBuffer: 2 ** 28 })).stdout;
  } catch (error) {
    const output = (error.stderr || error.stdout || error.message).slice(-4000);
    throw new Error(`${basename(command)} ${args.join(' ')} failed in ${cwd}:\n${output}`);
  }
}

/** The CLI a folder runs: its own install first (the site pins its own Playwright), then the root's. */
const binOf = (root, cwd, name) =>
  [join(root, cwd), root].map((folder) => join(folder, 'node_modules/.bin', name)).find(existsSync) ?? name;

/** The files a Vitest config collects, by project name unless `runner` names them. */
async function vitestFiles(root, { cwd, config, runner }) {
  const folder = mkdtempSync(join(tmpdir(), 'test-layout-'));
  try {
    const out = join(folder, 'files.json');
    const args = ['list', '--filesOnly', `--json=${out}`, ...(config ? ['--config', config] : [])];
    await run(root, cwd, binOf(root, cwd, 'vitest'), args);
    return JSON.parse(readFileSync(out, 'utf8')).map((file) => ({
      path: relative(root, file.file),
      runner: runner ?? file.projectName.replace(/^@opendata-ai\/openchart-/, ''),
    }));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** The files a Playwright config lists, under `runner` or `playwright <testDir folder>` for each project. */
async function playwrightFiles(root, { cwd, env = {}, runner }) {
  // An inherited PLAYWRIGHT_JSON_OUTPUT_NAME would send the report to a file instead of stdout.
  const { PLAYWRIGHT_JSON_OUTPUT_NAME, ...inherited } = process.env;
  const args = ['test', '--list', '--reporter=json'];
  const report = JSON.parse(await run(root, cwd, binOf(root, cwd, 'playwright'), args, { ...inherited, ...env }));
  const folders = new Map(report.config.projects.map((project) => [project.name, basename(project.testDir)]));
  const files = [];
  const collect = (suite) => {
    for (const spec of suite.specs ?? []) {
      const path = relative(root, join(report.config.rootDir, spec.file));
      for (const { projectName } of spec.tests) {
        files.push({ path, runner: runner ?? `playwright ${folders.get(projectName)}` });
      }
    }
    for (const child of suite.suites ?? []) collect(child);
  };
  for (const suite of report.suites) collect(suite);
  return files;
}

/** The files the `node --test` lines of a command expand to in `root/cwd`. */
const nodeTestFiles = (root, cwd, command, runner) =>
  [...command.matchAll(/^node --test (.+)$/gm)]
    .flatMap(([, args]) => args.split(/\s+/).filter((arg) => !arg.startsWith('-')))
    .flatMap((pattern) => globSync(pattern, { cwd: join(root, cwd) }))
    .map((file) => ({ path: join(cwd, file), runner }));

/**
 * Asks every runner which test files it runs, listing only: no test executes, no browser starts
 * and nothing needs building first. Vitest projects keep their own names. Playwright projects that
 * share a `testDir` are one runner, named for the folder. The site's browser tests are listed the
 * way CI's shards pick them (`E2E_SHARD`), so a spec only an unsharded run finds counts as unrun.
 */
export async function discoverRunners(root) {
  const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts['test:scripts'];
  const lists = await Promise.all([
    vitestFiles(root, { cwd: '.' }),
    vitestFiles(root, { cwd: 'packages/vanilla', config: 'vitest.static.config.ts' }),
    vitestFiles(root, { cwd: 'site', runner: 'site unit' }),
    vitestFiles(root, { cwd: 'site', config: 'vitest.build.config.ts', runner: 'site build' }),
    playwrightFiles(root, { cwd: '.' }),
    playwrightFiles(root, { cwd: 'site', env: { E2E_SHARD: '1/1' }, runner: 'site browser' }),
    nodeTestFiles(root, '.', scripts, 'scripts'),
    run(root, 'site', 'make', ['-n', 'deploy-check']).then((recipe) =>
      nodeTestFiles(root, 'site', recipe, 'site deploy'),
    ),
  ]);
  return lists.flat();
}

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

/** Code-point order, so the order of problems never depends on the machine's locale. */
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byPath = (a, b) => byCodePoint(a.path, b.path);

/**
 * Lists every way the test tree breaks the layout rules, or nothing when it follows them.
 * `discovered` holds what the runners list, one `{ path, runner }` per file, project or case.
 * Test names are unique within each package, except that tests named for a module beside them
 * may repeat, since their folder already says which module they cover.
 */
export function checkTestLayout({
  tests,
  support = [],
  sources = new Set(),
  map,
  discovered,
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

  const runs = new Map();
  for (const { path, runner } of discovered) runs.set(path, new Set(runs.get(path)).add(runner));
  const ownersOf = (path) => [...(runs.get(path) ?? [])].sort(byCodePoint);
  const listed = report(mappedRunners(map), 'under "Runners"');
  const names = new Set(discovered.map((file) => file.runner));
  for (const name of [...names].sort(byCodePoint)) {
    if (!listed.has(name)) problems.push(`runner ${name} runs tests but is missing from docs/test-map.md`);
  }
  for (const name of [...listed].sort(byCodePoint)) {
    if (!names.has(name)) problems.push(`runner ${name} is in docs/test-map.md but runs no tests`);
  }
  const inTree = new Set(tests.map((file) => file.path));
  for (const path of [...runs.keys()].sort(byCodePoint)) {
    if (!inTree.has(path)) {
      problems.push(`${path} is run by ${ownersOf(path).join(' and ')} but is not in the test tree`);
    }
  }

  for (const file of [...tests].sort(byPath)) {
    const owners = ownersOf(file.path);
    const expected = expectedRunner(file.path) ?? 'no runner';
    if (owners.length === 0) problems.push(`${file.path} is not run by any runner`);
    else if (owners.length > 1) problems.push(`${file.path} is run by ${owners.join(' and ')}`);
    else if (owners[0] !== expected) {
      problems.push(`${file.path} is run by ${owners[0]}, but its folder and name place it in ${expected}`);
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

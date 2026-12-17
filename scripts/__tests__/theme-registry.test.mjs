/**
 * The theme role registry generates a compact host role table and the
 * reference table in docs/theme-roles.md. These tests regenerate both from a
 * clean copy, and bundle the built packages (run `bun run build` first) the
 * way a consumer would to check that registry prose and the theme checks stay
 * out of bundles that do not use them.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { CSS_TOKENS } from '@opendata-ai/openchart-core';
import { checkHostDefaults, HOST_ROLES } from '@opendata-ai/openchart-core/internal';
import { lazyImportsExternal } from '../bundle-boundaries.mjs';
import { STATIC_PNG_PEERS } from '../static-png-peers.mjs';

const { build } = createRequire(import.meta.resolve('tsup'))('esbuild');

const SCRIPT = 'scripts/generate-css-tokens.mjs';
const CORE = 'packages/core/src';
const PROJECTION = `${CORE}/styles/host-roles.generated.ts`;
const TABLE = 'docs/theme-roles.md';

/** Table rows of one `## heading` section of the role table, as arrays of cells. */
function section(markdown, heading) {
  const body = markdown.split(`## ${heading}\n`)[1].split('\n## ')[0];
  return body
    .split('\n')
    .filter((line) => line.startsWith('| `'))
    .map((line) => line.slice(2, -2).split(' | '));
}

const table = readFileSync(TABLE, 'utf8');
const sharedRows = section(table, 'Shared roles');
const unquote = (text) => text.replaceAll('`', '');

test('the role table classifies every public token and lists each host role once', () => {
  const listed = table
    .split('\n')
    .filter((line) => line.startsWith('| `--oc-'))
    .map((line) => unquote(line.split(' | ')[0].slice(2)));
  assert.equal(new Set(listed).size, listed.length, 'a role is listed twice');
  for (const { name } of CSS_TOKENS) assert.ok(listed.includes(name), `${name} is unclassified`);
  assert.deepEqual(
    sharedRows.map(([name, path]) => [unquote(name), unquote(path)]),
    Object.entries(HOST_ROLES).map(([name, role]) => [
      name,
      role.path.length ? role.path.map((key, i) => (typeof key === 'number' ? `[${key}]` : i ? `.${key}` : key)).join('') : 'reference surface',
    ]),
  );
});

test('the built host check enforces the generated bounds', () => {
  const { value, issues } = checkHostDefaults(
    { '--oc-title-size': 513, '--oc-title-weight': 0, '--oc-endpoint-column-gap': 0 },
    '/hostTheme',
  );
  assert.deepEqual(value, { '--oc-endpoint-column-gap': 0 });
  assert.deepEqual(issues.map((issue) => issue.path).sort(), [
    '/hostTheme/--oc-title-size',
    '/hostTheme/--oc-title-weight',
  ]);
});

test('a clean generator restores the host role projection and role table and catches drift', (t) => {
  const cwd = mkdtempSync(resolve(tmpdir(), 'oc-roles-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  cpSync(SCRIPT, resolve(cwd, SCRIPT));
  cpSync(CORE, resolve(cwd, CORE), { recursive: true });
  const run = (...args) => execFileSync('bun', [SCRIPT, ...args], { cwd, stdio: 'pipe' });
  run();
  for (const file of [PROJECTION, TABLE])
    assert.deepEqual(readFileSync(resolve(cwd, file)), readFileSync(file), file);

  for (const [file, from, to] of [
    [PROJECTION, "['colors', 'text']", "['colors', 'txt']"],
    [TABLE, '| `--oc-text` | `colors.text` |', '| `--oc-text` | `colors.txt` |'],
  ]) {
    const path = resolve(cwd, file);
    const committed = readFileSync(path, 'utf8');
    assert.ok(committed.includes(from), `${file} has no ${from}`);
    writeFileSync(path, committed.replace(from, to));
    assert.throws(() => run('--check'), (error) => {
      assert.equal(error.status, 1);
      assert.match(error.stderr.toString(), new RegExp(`${file.split('/').at(-1)} is out of date`));
      return true;
    });
    run();
    assert.equal(readFileSync(path, 'utf8'), committed);
    run('--check');
  }
});

async function bundle(source) {
  const result = await build({
    bundle: true,
    format: 'esm',
    platform: 'browser',
    minify: true,
    write: false,
    logLevel: 'error',
    external: [...STATIC_PNG_PEERS, 'gifenc'],
    plugins: [lazyImportsExternal],
    stdin: { contents: source, resolveDir: resolve('packages/vanilla') },
  });
  const { contents, text } = result.outputFiles[0];
  return { text, bytes: contents.length, gzipBytes: gzipSync(contents).length };
}

/** Distinctive runs of the registry's clear and derivation prose. */
const prose = [
  ...new Set(
    [...section(table, 'Shared roles').flatMap((row) => [row[6], row[7]]),
      ...['Derived roles', 'Interface utilities (CSS only)'].flatMap((heading) => section(table, heading).map((row) => row[4]))]
      .flatMap((cell) => cell.split(/[`'"\\]/))
      .map((run) => run.trim())
      .filter((run) => run.length >= 24),
  ),
];
/** Messages only the theme checks produce. */
const CHECK_MESSAGES = ['refers to itself', 'is not a publisher theme role', 'is not a theme key'];

const ENTRIES = [
  ['createChart', "import { createChart } from '@opendata-ai/openchart-vanilla'; console.log(createChart);"],
  ['createTable', "import { createTable } from '@opendata-ai/openchart-vanilla'; console.log(createTable);"],
  ['renderStaticSVG', "import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static'; console.log(renderStaticSVG);"],
];

test('the registry documents enough prose to probe for', () => {
  assert.ok(prose.length >= 15, `only ${prose.length} probes`);
});

for (const [name, source] of ENTRIES) {
  test(`${name} bundles no registry prose`, async (t) => {
    const { text, bytes, gzipBytes } = await bundle(source);
    t.diagnostic(`${name}: ${bytes} minified, ${gzipBytes} gzip`);
    assert.deepEqual(prose.filter((probe) => text.includes(probe)), []);
  });
}

test('the theme checks carry messages but no registry prose, and cost nothing unused', async (t) => {
  const checks = await bundle(
    "import { checkHostDefaults, checkThemeOverrides } from '@opendata-ai/openchart-core/internal'; console.log(checkHostDefaults, checkThemeOverrides);",
  );
  t.diagnostic(`theme checks: ${checks.bytes} minified, ${checks.gzipBytes} gzip`);
  for (const message of CHECK_MESSAGES) assert.ok(checks.text.includes(message), message);
  assert.deepEqual(prose.filter((probe) => checks.text.includes(probe)), []);

  const names = await bundle(
    "import { CSS_TOKEN_NAMES } from '@opendata-ai/openchart-core/internal'; console.log(CSS_TOKEN_NAMES);",
  );
  t.diagnostic(`CSS_TOKEN_NAMES alone: ${names.bytes} minified`);
  assert.deepEqual(CHECK_MESSAGES.filter((message) => names.text.includes(message)), []);
});

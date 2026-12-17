/**
 * Consumers who mount or render pay for token values, never the catalog's
 * documentation. Bundles the built packages the way a consumer's bundler
 * would (run `bun run build` first) and looks for the catalog's sections,
 * comments and consumer notes in the output.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { CSS_TOKENS } from '@opendata-ai/openchart-core';
import { lazyImportsExternal } from '../check-library-bundle.mjs';
import { STATIC_PNG_PEERS } from '../static-png-peers.mjs';

const { build } = createRequire(import.meta.resolve('tsup'))('esbuild');

async function bundle(specifier, name) {
  const result = await build({
    bundle: true,
    format: 'esm',
    platform: 'browser',
    minify: true,
    write: false,
    logLevel: 'error',
    external: [...STATIC_PNG_PEERS, 'gifenc'],
    plugins: [lazyImportsExternal],
    stdin: {
      contents: `import { ${name} } from '${specifier}'; console.log(${name});`,
      resolveDir: resolve('packages/vanilla'),
    },
  });
  const { contents, text } = result.outputFiles[0];
  return { text, bytes: contents.length, gzipBytes: gzipSync(contents).length };
}

/**
 * The longest run of each documentation string that a minifier leaves as
 * written: quotes, backslashes, line breaks and non-ASCII characters may be
 * escaped or re-quoted.
 * Headings too short to be distinctive ("Lines") are left out.
 */
const MIN_PROBE_LENGTH = 12;
const documentation = [
  ...new Set(
    CSS_TOKENS.flatMap(({ section, comment, consumers }) => [section, comment, consumers])
      .filter(Boolean)
      .map((doc) =>
        doc
          .split(/[^\x20-\x7e]|["'\\`]/)
          .map((run) => run.replace(/^[\s*]+/, '').trim())
          .reduce((a, b) => (b.length > a.length ? b : a)),
      )
      .filter((probe) => probe.length >= MIN_PROBE_LENGTH),
  ),
];

const CONSUMERS = [
  ['@opendata-ai/openchart-vanilla', 'createChart'],
  ['@opendata-ai/openchart-vanilla', 'createTable'],
  ['@opendata-ai/openchart-vanilla', 'createTileMap'],
  ['@opendata-ai/openchart-vanilla/static', 'renderStaticSVG'],
];

test('the catalog documents enough tokens to probe for', () => {
  assert.ok(documentation.length >= 30, `only ${documentation.length} documentation probes`);
});

for (const [specifier, name] of CONSUMERS) {
  test(`${name} carries token values without catalog documentation`, async (t) => {
    const { text, bytes, gzipBytes } = await bundle(specifier, name);
    t.diagnostic(`${name}: ${bytes} minified, ${gzipBytes} gzip`);
    // A value the stamped theme and export block read must still be there.
    assert.ok(text.includes('--oc-legend-text'), `${name} lost the token names`);
    const leaked = documentation.filter((probe) => text.includes(probe));
    assert.deepEqual(leaked, [], `${name} bundles catalog documentation`);
  });
}

test('importing the public catalog keeps all of its documentation', async (t) => {
  const { text, bytes, gzipBytes } = await bundle('@opendata-ai/openchart-core', 'CSS_TOKENS');
  t.diagnostic(`CSS_TOKENS: ${bytes} minified, ${gzipBytes} gzip`);
  const missing = documentation.filter((probe) => !text.includes(probe));
  assert.deepEqual(missing, [], 'the catalog import dropped documentation');
});

test('a clean generator restores the compact token values and both CSS modes', (t) => {
  const cwd = mkdtempSync(resolve(tmpdir(), 'oc-tokens-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const script = 'scripts/generate-css-tokens.mjs';
  const core = 'packages/core/src';
  cpSync(script, resolve(cwd, script));
  cpSync(core, resolve(cwd, core), { recursive: true });
  const outputs = ['token-defaults.generated.ts', 'tokens.css', 'dark.css'].map(
    file => `${core}/styles/${file}`,
  );
  for (const file of outputs) rmSync(resolve(cwd, file));
  const run = (...args) => execFileSync('bun', [script, ...args], { cwd, stdio: 'pipe' });
  assert.throws(() => run('--check'), error => {
    assert.equal(error.status, 1);
    for (const file of outputs) {
      assert.ok(error.stderr.includes(file.split('/').at(-1)), error.stderr.toString());
      assert.equal(existsSync(resolve(cwd, file)), false);
    }
    return true;
  });
  run();
  for (const file of outputs) assert.deepEqual(readFileSync(resolve(cwd, file)), readFileSync(file), file);
  run('--check');
});

/**
 * Consumers who mount or render pay for token values, never the catalog's
 * documentation. Bundles the built packages the way a consumer's bundler
 * would (run `bun run build` first) and looks for the catalog's sections,
 * comments and consumer notes in the output.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { CSS_TOKENS } from '@opendata-ai/openchart-core';
import { STATIC_PNG_PEERS } from '../static-png-peers.mjs';

const { build } = createRequire(import.meta.resolve('tsup'))('esbuild');

/** On-demand `import()` targets (GIF export) are not part of an entry's up-front cost. */
const lazyImportsExternal = {
  name: 'lazy-imports-external',
  setup(b) {
    b.onResolve({ filter: /.*/ }, (args) =>
      args.kind === 'dynamic-import' ? { path: args.path, external: true } : undefined,
    );
  },
};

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

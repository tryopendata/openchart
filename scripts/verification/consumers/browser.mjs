/** Offline browser smoke test of the release tarballs. Run after building all packages. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { placeFixture } from './fixture-files.mjs';
import { installPackedRelease } from './install.mjs';
import { packStagedPackages } from './pack.mjs';
import { rewriteForRelease, stagePackages } from './stage.mjs';

const repoRoot = join(import.meta.dirname, '../../..');
const corpus = JSON.parse(readFileSync(join(import.meta.dirname, '../inputs.json'), 'utf8'));
const work = realpathSync(mkdtempSync(join(tmpdir(), 'openchart-app-')));
const dir = join(work, 'consumer');

async function bundle() {
  const stage = join(work, 'stage');
  stagePackages(repoRoot, stage);
  rewriteForRelease(stage, join(repoRoot, '.github/workflows/release.yml'));
  const packed = packStagedPackages(stage, join(work, 'tarballs'));
  installPackedRelease(packed, dir, { repoRoot, optionalPeers: true });
  placeFixture(dir, 'Publisher.svelte');
  const entry = placeFixture(dir, 'browser-app.mjs');
  const { compile, compileModule } = createRequire(entry)('svelte/compiler');
  const app = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'svelte-client',
        setup(builder) {
          builder.onLoad({ filter: /\.svelte(\.js)?$/ }, ({ path }) => {
            const transform = path.endsWith('.svelte') ? compile : compileModule;
            const { js } = transform(readFileSync(path, 'utf8'), { filename: path, generate: 'client' });
            return { contents: js.code };
          });
        },
      },
    ],
  });
  return app.outputFiles[0].text;
}

const html = `<!doctype html><link rel="stylesheet" href="/styles.css">
<style>section { width: 580px; height: 400px; --oc-title-size: 23px }</style>
<section id="react"></section><section id="vue"></section><section id="svelte"></section>
<section id="network"></section>`;

/** All package assets come from the staged consumer, without a dev server or page dependencies. */
async function publisher(page, script) {
  const assets = new Map([
    ['/', ['text/html', html]],
    ['/app.js', ['text/javascript', script]],
    [
      '/styles.css',
      ['text/css', readFileSync(join(dir, 'node_modules/@opendata-ai/openchart-vanilla/dist/styles.css'))],
    ],
  ]);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const asset = url.origin === 'https://publisher.test' && assets.get(url.pathname);
    if (!asset) return route.abort();
    const [contentType, body] = asset;
    return route.fulfill({ contentType, body });
  });
  await page.goto('https://publisher.test/');
  await page.evaluate(async () => {
    window.app = await import('/app.js');
  });
}

async function adapters(page) {
  const ranking = corpus.find(({ id }) => id === 'comparison/bar-basic').spec;
  // Establish a known background when testing override warnings and keep the
  // transparent first mount as a positive control for structured diagnostics.
  const base = { ...ranking, theme: { ...ranking.theme, colors: { ...ranking.theme?.colors, background: '#fff' } } };
  const families = ['react', 'vue', 'svelte'];
  async function step(title, size, provider, component, paths = [], source = base) {
    const spec = { ...source, animation: false, chrome: { title } };
    await page.evaluate((args) => window.app.render(...args), [spec, provider, component]);
    await page.waitForFunction(
      (text) =>
        ['react', 'vue', 'svelte'].every(
          (id) => document.querySelector('#' + id + ' .oc-title')?.textContent === text,
        ),
      title,
    );
    assert.deepEqual(
      await page.evaluate(() => window.app.read()),
      families.map((id) => [id, title, size + 'px', paths]),
    );
  }
  await step('Publisher', 23, undefined, undefined, ['/theme/colors/background'], ranking);
  await step('Provider', 27, 27);
  await step('Local override', 29, 27, 29);
  await step('Bad local size', 27, 27, 'bad', ['/component/theme/chrome/title/fontSize']);
  await step('New provider', 31, 31);
  await page.evaluate((spec) => window.app.render(spec, 25), {
    ...base,
    animation: false,
    chrome: { title: 'New provider' },
  });
  await page.waitForFunction(() =>
    ['react', 'vue', 'svelte'].every(
      (id) => getComputedStyle(document.querySelector('#' + id + ' .oc-title')).fontSize === '25px',
    ),
  );
  assert.deepEqual(
    await page.evaluate(() => window.app.read()),
    families.map((id) => [id, 'New provider', '25px', []]),
  );
  await step('Back to CSS', 23);
  await page.evaluate(() => document.querySelector('#vue').style.setProperty('--oc-title-size', '25px'));
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('#vue .oc-title')).fontSize === '25px',
  );
  assert.deepEqual(
    await page.evaluate(() => window.app.read()),
    families.map((id) => [id, 'Back to CSS', id === 'vue' ? '25px' : '23px', []]),
  );
}

async function exercise(script) {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await publisher(page, script);
    const { spec } = corpus.find(({ id }) => id === 'flow/graph-basic');
    await page.evaluate((input) => window.app.network(input), spec);
    await page.locator('#network canvas').first().waitFor();
    const { before, after, selection, size, webgl } = await page.evaluate(
      (id) => window.app.recolor(id),
      spec.nodes[0].id,
    );
    assert.equal(webgl, true);
    assert.equal(size, '31px');
    assert.deepEqual(selection, [spec.nodes[0].id]);
    assert.deepEqual(after, before);
    await adapters(page);
    await page.evaluate(() => window.app.dispose());
    assert.deepEqual(await page.locator('section :is(svg, canvas)').allTextContents(), []);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

try {
  await exercise(await bundle());
  console.log('Packed React, Vue, Svelte and WebGL publisher checks passed.');
} finally {
  rmSync(work, { recursive: true, force: true });
}

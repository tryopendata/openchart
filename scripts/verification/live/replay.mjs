/** Supplies local browser assets on an intercepted origin, including the graph worker. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus, platform, release } from 'node:os';
import { chromium } from '@playwright/test';
import { sha256 } from './controls.mjs';

const root = new URL('../../../', import.meta.url);
const displayFont = process.env.OPENCHART_SCHIBSTED_WOFF2;
const origin = 'https://openchart.test';
const settings = {
  colorScheme: 'light',
  reducedMotion: 'reduce',
  locale: 'en-US',
  timezoneId: 'UTC',
  deviceScaleFactor: 1,
};
const html = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/styles.css">
<style>
@font-face { font-family: "Inter Variable"; font-weight: 100 900; src: url(/inter.woff2) }
body { margin: 0; background: #fff }
body.dark { background: #09090b }
main { display: flex; flex-wrap: wrap; align-items: flex-start }
</style><body><main></main></body>`;

/**
 * Builds a browser ESM bundle from the workspace distributions.
 * @throws {Error} When the local build, font or Bun is unavailable.
 */
function assets() {
  const bundle = execFileSync(
    'bun',
    ['build', 'scripts/verification/live/mounts.mjs', '--target=browser'],
    {
      cwd: root,
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  const files = new Map([
    ['/', ['text/html', html]],
    ['/mounts.js', ['text/javascript', bundle]],
    ['/styles.css', ['text/css', readFileSync(new URL('packages/vanilla/dist/styles.css', root))]],
    [
      '/simulation-worker.js',
      [
        'text/javascript',
        readFileSync(new URL('packages/vanilla/dist/simulation-worker.js', root)),
      ],
    ],
    [
      '/inter.woff2',
      ['font/woff2', readFileSync(new URL('examples/public/fonts/InterVariable.woff2', root))],
    ],
  ]);
  if (displayFont) files.set('/display.woff2', ['font/woff2', readFileSync(displayFont)]);
  return files;
}

/**
 * Keeps each run offline and pins browser settings independently of the requested theme.
 * @throws {Error} If the build, browser or revision can't be loaded or the replay fails.
 */
export async function replay(run) {
  const files = assets();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext(settings);
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      const asset = url.origin === origin && files.get(url.pathname);
      if (!asset) return route.abort();
      const [contentType, body] = asset;
      return route.fulfill({ contentType, body });
    });
    return await run(context, {
      revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
      version: JSON.parse(readFileSync(new URL('packages/vanilla/package.json', root))).version,
      node: process.version,
      bun: execFileSync('bun', ['--version'], { encoding: 'utf8' }).trim(),
      chromium: browser.version(),
      settings,
      machine: [platform(), release(), cpus()[0].model],
      assetsSha256: Object.fromEntries(
        [...files].map(([name, [, bytes]]) => [name, sha256(bytes)]),
      ),
    });
  } finally {
    await browser.close();
  }
}

/**
 * Opens a fresh document with the control font loaded before the first measurement.
 * @throws {Error} If the page, assets or browser diagnostics fail.
 */
async function prepare(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(origin);
  await page.evaluate(async (includeDisplay) => {
    if (includeDisplay) {
      const face = new FontFace('Schibsted Grotesk Variable', 'url(/display.woff2)', {
        weight: '400 900',
      });
      document.fonts.add(await face.load());
    }
    await document.fonts.load('600 26px "Inter Variable"');
    await document.fonts.ready;
    window.live = await import('/mounts.js');
  }, Boolean(displayFont));
}

/**
 * Preserves browser failures and teardown evidence even on a failed assertion.
 * @throws {Error} If Playwright can't open or close the isolated page.
 */
export async function onPage(context, record, run) {
  const page = await context.newPage();
  const { errors, warnings } = record;
  record.workers = [];
  page.on('worker', (worker) => record.workers.push(worker.url()));
  page.on('pageerror', (error) => errors.push(error.stack));
  page.on('requestfailed', (request) =>
    errors.push(`${request.url()} ${request.failure().errorText}`),
  );
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
    if (message.type() === 'warning') warnings.push(message.text());
  });
  try {
    await prepare(page, record.width);
    await run(page);
  } catch (error) {
    errors.push(error.stack ?? String(error));
  } finally {
    try {
      record.cleanup = await page.evaluate(() => window.live.destroy());
      record.cleanup.workers = page.workers().map((worker) => worker.url());
      const { remaining, workers } = record.cleanup;
      if (remaining.length || workers.length)
        errors.push('Mounted content or workers survived destroy');
    } catch (error) {
      errors.push(error.stack ?? String(error));
    }
    await page.close();
  }
}

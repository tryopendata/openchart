/**
 * Builds the mixed consumer app with the Vite version its own lockfile pins, against the packed
 * packages installed beside it. Output stays in memory so the graph and browser checks read the
 * same bytes.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const FIXTURE = join(import.meta.dirname, '../fixtures/mixed-app');

/** The families the app draws. */
export const FAMILIES = ['chart', 'table', 'map', 'sequence'];

/**
 * Each app by name: the pages it builds together and the code its reader opts into. `reader`
 * picks an adapter at runtime, `pages` builds one entry per family in one graph, and each
 * `<family>-only` app is the single import the shared graphs are compared with.
 */
export const APPS = {
  reader: { pages: ['lazy'], player: true, migrations: true },
  'reader without migrations': { pages: ['lazy'], player: true, migrations: false },
  'reader without playback': { pages: ['lazy'], player: false, migrations: true },
  pages: { pages: FAMILIES.map((family) => `${family}-page`), player: true, migrations: true },
  'chart only': { pages: ['chart-only'], player: false, migrations: false },
  'table only': { pages: ['table-only'], player: false, migrations: false },
  'map only': { pages: ['map-only'], player: false, migrations: false },
};

/**
 * Copies the app into a consumer that already holds the packed release and installs its Vite.
 *
 * @throws {Error} When the frozen install fails, for example offline with a cold Bun cache.
 */
export function installMixedApp(consumerRoot, toolsRoot) {
  cpSync(join(FIXTURE, 'src'), join(consumerRoot, 'src'), { recursive: true });
  cpSync(join(FIXTURE, 'page.html'), join(consumerRoot, 'page.html'));
  // The tools sit outside the consumer, so Vite's dependencies can't satisfy a missing one of ours.
  for (const file of ['package.json', 'bun.lock']) cpSync(join(FIXTURE, file), join(toolsRoot, file));
  const run = spawnSync('bun', ['install', '--frozen-lockfile'], { cwd: toolsRoot, encoding: 'utf8' });
  if (run.error) throw new Error('Could not start bun for the mixed consumer', { cause: run.error });
  if (run.status !== 0) throw new Error(`Installing the mixed consumer's Vite exited ${run.status}:\n${run.stderr}`);
}

/** Chains the packed packages' own maps, so emitted code traces to a source module, not a dist chunk. */
const packedSourceMaps = {
  name: 'packed-source-maps',
  load(id) {
    if (!/@opendata-ai\/openchart-\w+\/dist\/.+\.js$/.test(id) || !existsSync(`${id}.map`)) return null;
    return { code: readFileSync(id, 'utf8'), map: JSON.parse(readFileSync(`${id}.map`, 'utf8')) };
  },
};

/**
 * Builds one app for production.
 *
 * @param options.plugins - Extra Vite plugins, which tests use to plant a fault in the app's source.
 * @returns The build's chunks by file name, and its other files (pages and styles) by file name.
 * @throws {Error} When Vite can't build the app.
 */
export async function buildApp({ consumerRoot, toolsRoot }, { pages, player, migrations }, { plugins = [] } = {}) {
  const { build } = await import(pathToFileURL(vitePath(toolsRoot)).href);
  const template = readFileSync(join(consumerRoot, 'page.html'), 'utf8');
  for (const page of pages) writeFileSync(join(consumerRoot, `${page}.html`), template.replace('__ENTRY__', page));
  const { output } = await build({
    root: consumerRoot,
    configFile: false,
    logLevel: 'error',
    mode: 'production',
    define: { __PLAYER__: String(player), __MIGRATIONS__: String(migrations) },
    plugins: [packedSourceMaps, ...plugins],
    build: {
      write: false,
      minify: true,
      sourcemap: 'hidden',
      // One chart page is over Vite's default; the limits in limits.mjs are the check.
      chunkSizeWarningLimit: 2000,
      rolldownOptions: { input: pages.map((page) => join(consumerRoot, `${page}.html`)) },
    },
  });
  const chunks = new Map(output.filter(({ type }) => type === 'chunk').map((chunk) => [chunk.fileName, chunk]));
  const assets = new Map(output.filter(({ type }) => type === 'asset').map((asset) => [asset.fileName, asset.source]));
  return { chunks, assets };
}

function vitePath(toolsRoot) {
  const manifest = createRequire(join(toolsRoot, 'package.json')).resolve('vite/package.json');
  return join(manifest, '..', JSON.parse(readFileSync(manifest, 'utf8')).exports['.']);
}

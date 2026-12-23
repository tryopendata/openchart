/**
 * Builds the mixed consumer app with the Vite version its own lockfile pins, against the packed
 * packages installed beside it. Output stays in memory so the graph and browser checks read the
 * same bytes.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The families the app draws. */
const FAMILIES = ['chart', 'table', 'map', 'sequence'];
const STILL = FAMILIES.filter((family) => family !== 'sequence');

const control = (family) => ({
  pages: [`${family}-only`],
  families: [family],
  player: family === 'sequence',
  migrations: false,
  control: true,
});

/**
 * Each app by name: the pages it builds together, the families it draws and the code its reader
 * opts into. `reader` picks an adapter at runtime and `pages` builds one entry per family in one
 * graph. Each `control` app is the single import the shared graphs are compared with.
 */
export const APPS = {
  reader: { pages: ['lazy'], families: FAMILIES, player: true, migrations: true },
  'reader without migrations': { pages: ['lazy'], families: FAMILIES, player: true, migrations: false },
  'reader without playback': { pages: ['lazy'], families: STILL, player: false, migrations: true },
  pages: { pages: FAMILIES.map((family) => `${family}-page`), families: FAMILIES, player: true, migrations: true },
  ...Object.fromEntries(FAMILIES.map((family) => [`${family} only`, control(family)])),
};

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

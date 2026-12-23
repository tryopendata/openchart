/** Reads a build's chunk graph: what one family downloads before it draws, and which source it came from. */
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';

const { SourceMapConsumer } = createRequire(import.meta.resolve('tsup'))('source-map');

/**
 * The files a browser needs before the given chunks can run: each one and everything it imports
 * statically. Dynamic imports are left out, since they load on use.
 *
 * @throws {Error} When a chunk imports a file the build doesn't contain.
 */
export function staticClosure(chunks, roots) {
  const files = new Set();
  const visit = (file, importer) => {
    if (files.has(file)) return;
    const chunk = chunks.get(file);
    if (!chunk) throw new Error(`${importer} imports ${file}, which is not in the build`);
    files.add(file);
    for (const dependency of chunk.imports) visit(dependency, file);
  };
  for (const root of roots) visit(root, 'The page');
  return files;
}

/**
 * The chunk that holds one of the app's own modules.
 *
 * @throws {Error} When the module is missing from the build.
 */
export function chunkOf(chunks, module) {
  const found = [...chunks.values()].find(({ moduleIds }) => moduleIds.some((id) => id.endsWith(`/src/${module}.js`)));
  if (!found) throw new Error(`No chunk contains src/${module}.js`);
  return found.fileName;
}

/**
 * The files each family loads before it draws, in a build of `pages` as named by `APPS`.
 *
 * @throws {Error} When a page or a family's adapter is missing from the build.
 */
export function familyClosures(chunks, pages, families) {
  const closures = {};
  for (const family of families) {
    const page = pages.find((name) => name.startsWith(`${family}-`)) ?? pages[0];
    closures[family] = staticClosure(chunks, [chunkOf(chunks, page), chunkOf(chunks, family)]);
  }
  return closures;
}

/** Counts, minified bytes and gzip bytes of a set of files, each compressed on its own as a server would. */
export function sizeOf(chunks, files) {
  const code = [...files].map((file) => chunks.get(file).code);
  return {
    files: code.length,
    minified: code.reduce((total, text) => total + Buffer.byteLength(text), 0),
    gzip: code.reduce((total, text) => total + gzipSync(text, { level: 9 }).length, 0),
  };
}

/**
 * Minified bytes by source module (such as `vanilla/src/table-mount.ts`) across a set of files.
 * Only mapped output counts: a map's `sources` list also names modules whose code was dropped.
 *
 * @throws {Error} When a chunk with packaged or app code has no source map.
 */
export async function emittedSources(chunks, files) {
  const bytes = new Map();
  for (const file of files) {
    const { code, map, moduleIds } = chunks.get(file);
    // The bundler's own helpers are virtual modules and come without a map.
    if (moduleIds.every((id) => id.startsWith('\0'))) continue;
    if (!map) throw new Error(`${file} has no source map, so its contents can't be checked`);
    const lines = code.split('\n');
    await SourceMapConsumer.with(JSON.parse(JSON.stringify(map)), null, (consumer) => {
      let previous;
      const close = (line, column) => {
        if (!previous?.source) return;
        const end = line === previous.line ? column : lines[previous.line - 1].length;
        const name = sourceName(previous.source);
        bytes.set(name, (bytes.get(name) ?? 0) + end - previous.column);
      };
      consumer.eachMapping(({ source, generatedLine, generatedColumn }) => {
        close(generatedLine, generatedColumn);
        previous = { source, line: generatedLine, column: generatedColumn };
      });
      close(Infinity, 0);
    });
  }
  return bytes;
}

/** Shortens a mapped path to its package and file, or the app's own `src/` path. */
function sourceName(source) {
  const own = source.match(/@opendata-ai\/openchart-(\w+)\/(src\/.+)$/);
  if (own) return `${own[1]}/${own[2]}`;
  const dependency = source.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\/(?!.*node_modules\/)/);
  return dependency ? dependency[1] : source.replace(/^(?:\.\.\/)+/, '');
}

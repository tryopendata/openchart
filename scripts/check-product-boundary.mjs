/** Keep the optional authoring product out of every published library package. */
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { checkImportGraph } from './import-graph/check.mjs';
import { STATIC_PNG_PEERS } from './static-png-peers.mjs';
const forbidden =
  /(?:from|import\s*\()\s*['"](?:[^'"]*(?:apps\/studio|examples\/src)|motion(?:\/[^'"]*)?|d3-dsv|world-atlas|@opendata-ai\/studio)['"]/;
const internalEntry =
  /\b(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)['"`]@opendata-ai\/openchart-(core|engine)\/internal['"`]/g;

function checkRendererImports(file, source) {
  const [owner, directory] = relative('packages', file).split(sep);
  if (directory !== 'src') return;
  for (const [, provider] of source.matchAll(internalEntry)) {
    if (owner === 'vanilla' || (owner === 'engine' && provider === 'core')) continue;
    throw new Error(`Internal renderer import in ${file.split(sep).join('/')}`);
  }
}

async function walk(path) {
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (['node_modules', 'dist', '__tests__'].includes(entry.name)) continue;
    const file = join(path, entry.name);
    if (entry.isDirectory()) await walk(file);
    else if (/\.(?:[cm]?[jt]sx?|svelte|vue|json)$/.test(file)) {
      const source = await readFile(file, 'utf8');
      if (forbidden.test(source)) throw new Error(`Product dependency in library: ${file}`);
      checkRendererImports(file, source);
    }
  }
}
await walk('packages');
const vanilla = JSON.parse(await readFile('packages/vanilla/package.json', 'utf8'));
if (!vanilla.exports['./static-png']?.import || !vanilla.exports['./static-png']?.types)
  throw new Error('The optional PNG API needs its own ./static-png JS and type exports.');
for (const name of STATIC_PNG_PEERS) {
  if (
    vanilla.dependencies[name] ||
    !vanilla.peerDependencies[name] ||
    !vanilla.peerDependenciesMeta[name]?.optional ||
    !vanilla.devDependencies[name]
  )
    throw new Error(
      `${name} must be an optional PNG peer and a development dependency, never a mandatory dependency.`,
    );
}
if (
  /\b(?:renderStaticPNG|createFontMeasure|StaticFont|StaticFontError|StaticPNGError|StaticPNGOptions)\b/.test(
    await readFile('packages/vanilla/src/static.ts', 'utf8'),
  )
)
  throw new Error('PNG and font APIs belong to ./static-png, not ./static.');
for (const name of await readdir('packages')) {
  const manifest = JSON.parse(await readFile(`packages/${name}/package.json`, 'utf8'));
  for (const dependency of Object.keys({
    ...manifest.dependencies,
    ...manifest.peerDependencies,
  })) {
    if (
      ['motion', 'framer-motion', 'd3-dsv', 'world-atlas', '@opendata-ai/studio'].includes(
        dependency,
      )
    )
      throw new Error(`Product dependency ${dependency} in ${manifest.name}`);
  }
}
const imports = checkImportGraph(process.cwd());
if (imports.notices.length) console.log(`${imports.notices.join('\n\n')}\n`);
if (imports.problems.length) {
  console.error(imports.problems.join('\n\n'));
  process.exit(1);
}
console.log(`Import direction verified in ${imports.files} source files, with no eager import cycles.`);
console.log('Library/product boundary verified. Published packages contain no application dependencies.');

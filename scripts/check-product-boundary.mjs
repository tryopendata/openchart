/** Keep the optional authoring product out of every published library package. */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { STATIC_PNG_PEERS } from './static-png-peers.mjs';
const forbidden =
  /(?:from|import\s*\()\s*['"](?:[^'"]*(?:apps\/studio|examples\/src)|motion(?:\/[^'"]*)?|d3-dsv|world-atlas|@opendata-ai\/studio)['"]/;
async function walk(path) {
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (['node_modules', 'dist', '__tests__'].includes(entry.name)) continue;
    const file = join(path, entry.name);
    if (entry.isDirectory()) await walk(file);
    else if (/\.(?:tsx?|json)$/.test(file) && forbidden.test(await readFile(file, 'utf8')))
      throw new Error(`Product dependency in library: ${file}`);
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
console.log('Library/product boundary verified. Published packages contain no application dependencies.');

/** Check product dependencies and optional sequence code in built consumer bundles. */
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { forbidStaticPNGPeers, STATIC_PNG_PEERS } from './static-png-peers.mjs';

const require = createRequire(import.meta.resolve('tsup'));
const { build } = require('esbuild');
const { SourceMapConsumer } = require('source-map');

/**
 * Leave dynamic `import()` targets out of the bundle. They load on demand
 * (GIF export), so they are not part of what an entry costs up front.
 */
export const lazyImportsExternal = {
  name: 'lazy-imports-external',
  setup(b) {
    b.onResolve({ filter: /.*/ }, (args) =>
      args.kind === 'dynamic-import' ? { path: args.path, external: true } : undefined,
    );
  },
};

const vanilla = '@opendata-ai/openchart-vanilla';
const entries = [
  ['createChart', vanilla],
  ['chartSequence', `${vanilla}/sequence`],
  ['renderStaticSVG', `${vanilla}/static`],
  ['renderSequenceStepSVG', `${vanilla}/static`],
  ['renderStaticPNG', `${vanilla}/static-png`],
  ['createFontMeasure', `${vanilla}/static-png`],
];

/** Keep the source map separate so it contributes no bytes to size measurements. */
export const consumerMap = { outfile: 'consumer.js', sourcemap: 'external', sourcesContent: false };

const timing = 'packages/core/src/motion/sequence.ts';
const engine = 'packages/engine/src/sequence/';
const prepare = `${engine}prepare.ts`;
const scene = 'packages/vanilla/src/sequence/';
const player = `${scene}player.ts`;
const still = `${scene}static.ts`;

// Ordinary charts own the session lifetime and reader state, even without a player.
const chartHost = new Set(['host', 'bridge', 'inspection'].map((file) => `${scene}${file}.ts`));

function allowedSource(name, source) {
  if (name === 'chartSequence') return source !== still;
  if (name === 'renderSequenceStepSVG')
    return !source.startsWith(scene) || source === still || source === `${scene}preflight.ts`;
  return (name === 'createChart' || name === 'Chart') && chartHost.has(source);
}

/**
 * Verify which optional modules contributed code to a minified consumer.
 * @throws {Error} If mappings are missing or the consumer retains the wrong sequence modules.
 */
export async function checkSequenceBundle(name, outputFiles, entry) {
  const label = entry ? `${name} from ${entry}` : name;
  const map = outputFiles.find((file) => file.path.endsWith('.js.map'));
  if (!map) throw new Error(`Cannot check sequence code in ${label} without a consumer source map.`);
  const sources = new Set();
  // The map's sources array includes discarded code in shared chunks. Only a
  // mapping to emitted bytes proves a module survived tree shaking.
  await SourceMapConsumer.with(map.text, null, (consumer) => {
    consumer.eachMapping(({ source }) => {
      if (source === timing || source?.startsWith(engine) || source?.startsWith(scene))
        sources.add(source);
    });
  });

  const leaked = [...sources].filter((source) => !allowedSource(name, source));
  if (leaked.length)
    throw new Error(`${label} retained unexpected sequence code: ${leaked.join(', ')}`);
  if (name === 'chartSequence' || name === 'renderSequenceStepSVG') {
    const required = [timing, prepare, name === 'chartSequence' ? player : still];
    const missing = required.filter((source) => !sources.has(source));
    if (missing.length) throw new Error(`${label} is missing sequence code: ${missing.join(', ')}`);
  }
}

function checkPNGPeers(name, outputs) {
  const imports = Object.values(outputs).flatMap((output) => output.imports);
  for (const peer of STATIC_PNG_PEERS.filter(
    (peer) => name === 'renderStaticPNG' || peer !== '@cf-wasm/resvg',
  ))
    if (
      !imports.some(
        (imported) =>
          imported.external && (imported.path === peer || imported.path.startsWith(`${peer}/`)),
      )
    )
      throw new Error(`Optional peer ${peer} must remain an external import of ${name}.`);
}

function bundleConsumer(name, entry, png) {
  return build({
    ...consumerMap,
    stdin: {
      contents: `export { ${name} } from '${entry}';`,
      resolveDir: resolve('packages/vanilla'),
    },
    bundle: true,
    minify: true,
    platform: 'browser',
    format: 'esm',
    metafile: true,
    write: false,
    external: [
      'gifenc',
      'happy-dom',
      'three',
      '3d-force-graph',
      'three-spritetext',
      ...(png ? STATIC_PNG_PEERS : []),
    ],
    plugins: png ? [] : [forbidStaticPNGPeers],
  });
}

async function checkConsumer(name, entry) {
  const png = entry.endsWith('/static-png');
  const { metafile, outputFiles } = await bundleConsumer(name, entry, png);
  const inputs = Object.keys(metafile.inputs);
  for (const file of inputs)
    if (
      /(?:apps\/studio|examples\/|framer-motion|motion-dom|d3-dsv|world-atlas|react-dom|node_modules\/react\/)/.test(
        file,
      )
    )
      throw new Error(`Product code leaked into ${entry} consumer: ${file}`);
  if (png) checkPNGPeers(name, metafile.outputs);
  await checkSequenceBundle(name, outputFiles, entry);
  const bytes = outputFiles.find((file) => file.path.endsWith('.js')).contents;
  return {
    entry: `${name} from ${entry}`,
    modules: inputs.length,
    bytes: bytes.length,
    gzipBytes: gzipSync(bytes).length,
    productDependencies: 0,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [name, entry] of entries)
    console.log(JSON.stringify(await checkConsumer(name, entry), null, 2));
}

/** Assert the product boundary in a real consumer bundle, not just manifests. */
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { forbidStaticPNGPeers, STATIC_PNG_PEERS } from './static-png-peers.mjs';
const require = createRequire(import.meta.resolve('tsup'));
const { build } = require('esbuild');
for (const [name, entry, png] of [
  ['createChart', '@opendata-ai/openchart-vanilla', false],
  ['renderStaticSVG', '@opendata-ai/openchart-vanilla/static', false],
  ['renderStaticPNG', '@opendata-ai/openchart-vanilla/static-png', true],
  ['createFontMeasure', '@opendata-ai/openchart-vanilla/static-png', true],
]) {
  const result = await build({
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
  const inputs = Object.keys(result.metafile.inputs);
  for (const file of inputs)
    if (
      /(?:apps\/studio|examples\/|framer-motion|motion-dom|d3-dsv|world-atlas|react-dom|node_modules\/react\/)/.test(
        file,
      )
    )
      throw new Error(`Product code leaked into ${entry} consumer: ${file}`);
  if (png) {
    const imports = Object.values(result.metafile.outputs).flatMap((output) => output.imports);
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
  const bytes = result.outputFiles[0].contents;
  console.log(
    JSON.stringify(
      {
        entry: `${name} from ${entry}`,
        modules: inputs.length,
        bytes: bytes.length,
        gzipBytes: gzipSync(bytes).length,
        productDependencies: 0,
      },
      null,
      2,
    ),
  );
}

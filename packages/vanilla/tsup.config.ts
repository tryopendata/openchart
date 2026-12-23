import { defineConfig } from 'tsup';
import { copyFileSync, existsSync, mkdirSync } from 'fs';
import { resolve, dirname } from 'path';

/** The files behind the export map in package.json. */
const publicEntries = [
  'src/index.ts',
  'src/static.ts',
  'src/static-png-entry.ts',
  'src/sequence/index.ts',
  'src/story/index.ts',
  'src/export-gif.ts',
  'src/graph-3d/index.ts',
];

/**
 * Built only to split the root entry's code by mount, so an app that loads charts, tables and
 * maps on demand shares less between them. Not exported and without declarations: import the
 * factories from the package root. `bun run check:mixed-consumer` measures the effect.
 */
const splitPoints = ['src/mount.ts', 'src/table-mount.ts', 'src/map-mount.ts'];

export default defineConfig({
  entry: [...publicEntries, ...splitPoints],
  format: ['esm'],
  dts: { entry: publicEntries },
  sourcemap: true,
  clean: true,
  external: [
    '@opendata-ai/openchart-engine',
    '@opendata-ai/openchart-core',
    'gifenc',
    // Optional server-side PNG peers remain runtime dependencies of that entry only.
    '@cf-wasm/resvg',
    'fontkit',
    'bidi-js',
    'unicode-properties',
    'buffer',
    // Optional 3D peers: they must never be pulled into the default bundle.
    'three',
    '3d-force-graph',
    'three-spritetext',
  ],
  onSuccess: async () => {
    const src = resolve('../core/dist/styles.css');
    const dest = resolve('dist/styles.css');
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(src, dest);
    if (existsSync(`${src}.map`)) copyFileSync(`${src}.map`, `${dest}.map`);
  },
});

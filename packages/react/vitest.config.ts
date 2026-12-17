import { createRequire } from 'node:module';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Resolve React through react-dom so both share one instance under hoisted or
// isolated dependency layouts, without assuming package-local node_modules.
const require = createRequire(import.meta.url);
const reactDomPackage = require.resolve('react-dom/package.json');
const reactDomReal = path.dirname(reactDomPackage);
const reactFromDom = path.dirname(createRequire(reactDomPackage).resolve('react/package.json'));
const packages = path.resolve(__dirname, '..');
const vanillaRequire = createRequire(path.join(packages, 'vanilla/package.json'));

export default defineConfig({
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: [
      // Wrapper mocks and the real vanilla renderer must resolve the same library
      // instance under Bun's isolated install, even if a hoisted copy also exists.
      ...['three', 'three-spritetext', '3d-force-graph'].map((name) => ({
        find: new RegExp(`^${name}$`),
        replacement: vanillaRequire.resolve(name),
      })),
      // Workspace packages -> source (so side-effect imports fire)
      { find: '@opendata-ai/openchart-core/internal', replacement: `${packages}/core/src/internal.ts` },
      { find: '@opendata-ai/openchart-core', replacement: `${packages}/core/src/index.ts` },
      { find: '@opendata-ai/openchart-engine/internal', replacement: `${packages}/engine/src/internal.ts` },
      { find: '@opendata-ai/openchart-engine', replacement: `${packages}/engine/src/index.ts` },
      // Subpath first so the exact-string vanilla alias below doesn't swallow it.
      {
        find: '@opendata-ai/openchart-vanilla/sequence',
        replacement: `${packages}/vanilla/src/sequence/index.ts`,
      },
      {
        find: '@opendata-ai/openchart-vanilla/story',
        replacement: `${packages}/vanilla/src/story/index.ts`,
      },
      { find: '@opendata-ai/openchart-vanilla', replacement: `${packages}/vanilla/src/index.ts` },
      // React dedup: use react-dom's own copy so CJS require('react') matches
      { find: /^react\/(.*)/, replacement: `${reactFromDom}/$1` },
      { find: /^react$/, replacement: reactFromDom },
      { find: /^react-dom\/(.*)/, replacement: `${reactDomReal}/$1` },
      { find: /^react-dom$/, replacement: reactDomReal },
    ],
  },
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    setupFiles: ['./vitest.setup.ts'],
  },
});

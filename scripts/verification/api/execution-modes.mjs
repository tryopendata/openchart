/**
 * Names the public module entries Node can't import headless, with the reason. Their runtime
 * exports are read from the built files instead (see static-exports.mjs). Every other module
 * entry is imported, and an import failure is a broken entry.
 */
export const NOT_HEADLESS = new Map([
  ['@opendata-ai/openchart-react/graph-3d', 'browser: three.js reads window when it loads'],
  [
    '@opendata-ai/openchart-svelte',
    'framework: re-exports .svelte components that need the Svelte compiler',
  ],
  ['@opendata-ai/openchart-svelte/graph-3d', 'browser: three.js reads window when it loads'],
  ['@opendata-ai/openchart-vanilla/graph-3d', 'browser: three.js reads window when it loads'],
  ['@opendata-ai/openchart-vue/graph-3d', 'browser: three.js reads window when it loads'],
]);

/** Why script entries (workers) are never imported: they run in their own global scope. */
export const SCRIPT_MODE = 'worker: runs in its own global scope, never imported';

/** Recorded for entries imported in Node. */
export const HEADLESS_MODE = 'node';

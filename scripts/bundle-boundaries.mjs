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

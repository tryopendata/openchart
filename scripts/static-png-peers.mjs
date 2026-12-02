/** Optional runtime packages confined to the static-png subpath. */
export const STATIC_PNG_PEERS = [
  '@cf-wasm/resvg',
  'fontkit',
  'bidi-js',
  'unicode-properties',
  'buffer',
];

export function isStaticPNGPeer(specifier) {
  return (
    STATIC_PNG_PEERS.some((name) => specifier === name || specifier.startsWith(`${name}/`)) ||
    specifier === 'node:buffer'
  );
}

/** Fail even for an external/lazy import: SVG and browser entries need none of these. */
export const forbidStaticPNGPeers = {
  name: 'forbid-static-png-peers',
  setup(build) {
    build.onResolve({ filter: /.*/ }, ({ path }) =>
      isStaticPNGPeer(path)
        ? { errors: [{ text: `Optional PNG peer "${path}" leaked into an SVG/browser entry.` }] }
        : undefined,
    );
  },
};

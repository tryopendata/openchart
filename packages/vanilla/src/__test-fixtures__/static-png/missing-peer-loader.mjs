// Isolate missing-package resolution in a child process without changing the
// developer's installed packages. Every non-blocked import uses Node's resolver.
const peers = ['@cf-wasm/resvg', 'fontkit', 'bidi-js', 'unicode-properties', 'buffer'];
export async function resolve(specifier, context, nextResolve) {
  const missing = process.env.OPENCHART_MISSING_PEER;
  const normalized = specifier === 'node:buffer' ? 'buffer' : specifier;
  const peer = peers.find((name) => normalized === name || normalized.startsWith(`${name}/`));
  if (peer && (missing === 'all' || missing === peer)) {
    if (missing === 'all') process.stderr.write(`Unexpected PNG peer import: ${specifier}\n`);
    throw Object.assign(new Error(`Cannot find package '${peer}'`), {
      code: 'ERR_MODULE_NOT_FOUND',
    });
  }
  return nextResolve(specifier, context);
}

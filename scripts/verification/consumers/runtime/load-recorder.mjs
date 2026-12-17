/** Track imported files in Node's loader thread, including compiled Svelte components. */
let recorder;

/** Connect this fixture's report channel before Node starts resolving its imports. */
export function initialize(port) {
  recorder = port;
}

/** Record before delegating so a loader that supplies module source is visible too. */
export function load(url, context, nextLoad) {
  if (url.startsWith('file:')) recorder.postMessage(url);
  return nextLoad(url, context);
}

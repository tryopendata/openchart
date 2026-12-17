/**
 * Preloaded with --import into a consumer process. Records the URL of every
 * module the process loads, so the check can prove where OpenChart came from.
 */
import { registerHooks } from 'node:module';

/** Global key under which run-fixture.mjs reads the recorded URLs. */
export const LOADED_MODULES_KEY = Symbol.for('openchart.packedConsumer.loadedModules');

if (typeof registerHooks !== 'function') {
  throw new Error(`Packed consumer checks need module.registerHooks (Node 22.15 or later); this is ${process.version}`);
}

const loaded = new Set();
globalThis[LOADED_MODULES_KEY] = loaded;

registerHooks({
  load(url, context, nextLoad) {
    loaded.add(url);
    return nextLoad(url, context);
  },
});

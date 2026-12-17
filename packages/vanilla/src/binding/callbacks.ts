/**
 * Stable callback wrappers that always call the latest function an adapter supplied.
 * A mount receives the wrapper once at creation, so a handler added, removed or
 * replaced later never forces a recreation and is never missed.
 */

// biome-ignore lint/suspicious/noExplicitAny: callback parameters are contravariant, so any record of functions must be accepted.
type AnyCallback = (...args: any[]) => unknown;

/** A record of optional callbacks, as an adapter's props carry them. */
export type CallbackRecord = { [key: string]: AnyCallback | undefined };

/** A wrapper for one callback. It returns undefined while no callback is supplied. */
export type StableCallback<F> = F extends AnyCallback
  ? (...args: Parameters<F>) => ReturnType<F> | undefined
  : never;

/** Holds the latest callbacks and hands out one stable wrapper per key. */
export function createLatestCallbacks<C extends CallbackRecord>() {
  let latest: Partial<C> | undefined;
  const wrappers = new Map<keyof C, AnyCallback>();
  return {
    set(next: Partial<C> | undefined) {
      latest = next;
    },
    get<K extends keyof C>(key: K): StableCallback<NonNullable<C[K]>> {
      let wrapper = wrappers.get(key);
      if (!wrapper) {
        wrapper = (...args: unknown[]) => latest?.[key]?.(...args);
        wrappers.set(key, wrapper);
      }
      return wrapper as StableCallback<NonNullable<C[K]>>;
    },
  };
}

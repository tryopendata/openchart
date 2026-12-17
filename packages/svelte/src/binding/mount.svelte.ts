/**
 * Svelte glue for the vanilla mount binding, shared by every component and hook.
 *
 * One effect per instance reads every input the binding decides on, so Svelte tracks
 * them all, then syncs without tracking. The binding chooses between update, restyle and
 * recreation; this module only keeps the live instance reactive and tears it down.
 */

import {
  type BindableInstance,
  type CallbackRecord,
  createMountBinding,
  type MountBinding,
  type MountBindingInput,
  type MountFamily,
} from '@opendata-ai/openchart-vanilla';
import { untrack } from 'svelte';

/** A mount driven by one binding, with its live instance as reactive state. */
export interface BoundMount<I, S, U, T, C> {
  /** Apply an imperative spec edit and publish any replacement instance. */
  replaceSpec(spec: S): void;
  readonly binding: MountBinding<I, S, U, T, C>;
  /** The live instance; replaced when a structural change recreates it. Reactive. */
  readonly instance: I | null;
}

/**
 * Drives a family's mount from reactive inputs until the owning component or action is
 * destroyed. Must run during component initialisation or inside an action.
 *
 * @param makeFamily - Builds the family. `latest` returns the callbacks of the newest sync,
 *   for options that must know whether a handler is installed right now.
 * @param read - Reads every input. Everything it touches becomes a dependency.
 * @param onCommit - Runs after any sync that changed the live instance or its accepted spec,
 *   including a rejected sync that recovered onto a new instance before throwing.
 * @throws From the effect, the mount's or validator's error for a rejected input. The
 *   accepted view stays, and Svelte reports the error through the flush that applied it.
 */
export function bindMount<
  I extends BindableInstance<S, U>,
  S,
  U = object,
  T = undefined,
  C extends CallbackRecord = CallbackRecord,
>(
  makeFamily: (latest: () => Partial<C>) => MountFamily<I, S, U, T, C>,
  read: () => MountBindingInput<S, U, T, C>,
  onCommit?: (binding: MountBinding<I, S, U, T, C>) => void,
): BoundMount<I, S, U, T, C> {
  let callbacks: Partial<C> = {};
  const binding = createMountBinding(makeFamily(() => callbacks));
  let instance = $state.raw<I | null>(null);
  let committedSpec: S | undefined;

  function publish() {
    const live = binding.instance ?? null;
    const spec = binding.accepted?.spec;
    if (live === instance && spec === committedSpec) return;
    instance = live;
    committedSpec = spec;
    onCommit?.(binding);
  }

  $effect(() => {
    const input = read();
    // Svelte state edited in place (`spec.mark = ...`) must rerun this effect too.
    trackPlainData(input);
    untrack(() => {
      callbacks = input.callbacks ?? {};
      try {
        binding.sync(input);
      } finally {
        publish();
      }
    });
  });

  $effect(() => () => {
    binding.dispose();
    instance = null;
    committedSpec = undefined;
  });

  return {
    binding,
    replaceSpec(spec) {
      try {
        binding.replaceSpec(spec);
      } finally {
        publish();
      }
    },
    get instance() {
      return instance;
    },
  };
}

/**
 * Reads every property of the plain records and arrays in `value`, so the running effect
 * depends on all of them. Other values (class instances, sequences, functions) are
 * compared by identity in the binding, so their insides are never read.
 */
export function trackPlainData(value: unknown, seen = new Set<object>()): void {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  if (!Array.isArray(value)) {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return;
  }
  seen.add(value);
  for (const key of Object.keys(value))
    trackPlainData((value as Record<string, unknown>)[key], seen);
}

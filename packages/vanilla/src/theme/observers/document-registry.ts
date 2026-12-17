/**
 * The lazy per-document registry behind host theme subscriptions. A document gets one
 * MutationObserver, font and color-scheme listeners and one frame queue when its first mount
 * subscribes, and releases them when its last mount leaves.
 */

import { type AncestorTargets, createAncestorTargets } from './ancestor-targets';
import { type ColorSchemeSignal, createColorSchemeSignal } from './color-scheme';
import { createFrameQueue, type FrameQueue } from './frame-queue';
import type { Registration } from './registration';

/** The shared signal sources and frame queue for every mount in one document. */
export interface DocumentRegistry {
  join(registration: Registration): void;
  /** Invalidate the registration's pending delivery and re-track its ancestors and mode. */
  rebind(registration: Registration): void;
  leave(registration: Registration): void;
}

const registries = new WeakMap<Document, DocumentRegistry>();

/**
 * Returns the document's registry, creating it on first use. Documents without a window that
 * can observe and schedule frames (one from `createHTMLDocument`, or a server DOM without
 * those APIs) get none, and their mounts refresh only when sampled explicitly.
 */
export function registryFor(doc: Document): DocumentRegistry | undefined {
  const existing = registries.get(doc);
  if (existing) return existing;
  const view = doc.defaultView as (Window & { MutationObserver?: typeof MutationObserver }) | null;
  const observerType = view?.MutationObserver;
  if (!view || !observerType || typeof view.requestAnimationFrame !== 'function') return undefined;
  const registry = createDocumentRegistry(doc, view, observerType);
  registries.set(doc, registry);
  return registry;
}

function createDocumentRegistry(
  doc: Document,
  view: Window,
  observerType: typeof MutationObserver,
): DocumentRegistry {
  const members = new Set<Registration>();
  const queue: FrameQueue = createFrameQueue(view, {
    afterRead: (read) => {
      // Reparenting has no signal of its own; a sample is when the chain gets rechecked.
      for (const registration of read) if (registration.live) targets.track(registration);
    },
    afterCommit: (registration) => targets.drain(registration),
  });
  const targets: AncestorTargets = createAncestorTargets(doc, observerType, queue.mark);
  const colorScheme: ColorSchemeSignal = createColorSchemeSignal(view, () => {
    for (const registration of members) if (registration.automatic) queue.mark(registration);
  });

  // A face added after the first render has no pending load for createFontWatch to await.
  // Recheck the accepted font stacks in the same frame as any queued publisher changes.
  function fontsLoading() {
    // WebKit can omit loadingdone for dynamically registered faces.
    doc.fonts.ready.then(() => {
      for (const member of members) queue.mark(member);
    });
  }
  doc.fonts?.addEventListener?.('loading', fontsLoading);

  function syncColorScheme() {
    let automatic = 0;
    for (const registration of members) if (registration.automatic) automatic++;
    colorScheme.update(automatic);
  }

  return {
    join(registration) {
      members.add(registration);
      targets.track(registration);
      syncColorScheme();
    },
    rebind(registration) {
      queue.forget(registration);
      targets.drain(registration);
      targets.track(registration);
      syncColorScheme();
    },
    leave(registration) {
      if (!members.delete(registration)) return;
      queue.forget(registration);
      targets.untrack(registration);
      syncColorScheme();
      // forget() and untrack() above already cancelled the frame and released every target.
      if (members.size === 0) {
        doc.fonts?.removeEventListener?.('loading', fontsLoading);
        registries.delete(doc);
      }
    },
  };
}

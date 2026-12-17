/**
 * Watches the host and ancestor elements of every registration in one document with a single
 * attribute-only MutationObserver. Each watched element is observed without `subtree`, so
 * rendered descendants and unrelated branches never produce records.
 */

import { createPublisherChangeFilter } from './publisher-change';
import type { Registration } from './registration';

const OBSERVE: MutationObserverInit = { attributes: true, attributeOldValue: true };

/** The observer targets shared by every registration in one document. */
export interface AncestorTargets {
  /** Point a registration at its current ancestor chain, observing new elements and dropping unused ones. */
  track(registration: Registration): void;
  untrack(registration: Registration): void;
  /**
   * Route records that are queued but not yet delivered. `except` is the registration whose
   * own synchronous work produced them, so its own writes never signal it again.
   */
  drain(except?: Registration): void;
}

/** The host followed by its ancestors up to the root element, stopping at a shadow root. */
export function ancestorChain(host: HTMLElement): Element[] {
  const chain: Element[] = [];
  for (let el: Element | null = host; el; el = el.parentElement) chain.push(el);
  return chain;
}

/** Creates the targets for one document; `signal` marks a registration dirty. */
export function createAncestorTargets(
  doc: Document,
  observerType: typeof MutationObserver,
  signal: (registration: Registration) => void,
): AncestorTargets {
  const isPublisherChange = createPublisherChangeFilter(doc);
  const chains = new Map<Registration, Element[]>();
  const watchers = new Map<Element, Set<Registration>>();
  const observer = new observerType((records) => route(records));

  function route(records: MutationRecord[], except?: Registration) {
    for (const record of records) {
      const affected = watchers.get(record.target as Element);
      // Most records here are private writes from the committing mount.
      // Only parse old style declarations if another subscriber needs them.
      if (!affected || (except && affected.size === 1 && affected.has(except))) continue;
      if (!isPublisherChange(record)) continue;
      for (const registration of affected) if (registration !== except) signal(registration);
    }
  }

  function drain(except?: Registration) {
    route(observer.takeRecords(), except);
  }

  // Returns the elements no registration watches any more.
  function release(registration: Registration): Element[] {
    const dropped: Element[] = [];
    for (const el of chains.get(registration) ?? []) {
      const set = watchers.get(el);
      set?.delete(registration);
      if (set?.size === 0) {
        watchers.delete(el);
        dropped.push(el);
      }
    }
    chains.delete(registration);
    return dropped;
  }

  // MutationObserver can't stop watching one node, so dropping any target means reconnecting
  // to the rest. Pending records are routed first because disconnect() discards them.
  function reconnect() {
    drain();
    observer.disconnect();
    for (const el of watchers.keys()) observer.observe(el, OBSERVE);
  }

  return {
    track(registration) {
      const chain = ancestorChain(registration.host);
      const previous = chains.get(registration);
      if (previous && sameElements(previous, chain)) return;
      const dropped = release(registration);
      chains.set(registration, chain);
      const added: Element[] = [];
      for (const el of chain) {
        let set = watchers.get(el);
        if (!set) watchers.set(el, (set = new Set()));
        if (set.size === 0) added.push(el);
        set.add(registration);
      }
      const stale = dropped.filter((el) => !watchers.has(el));
      if (stale.length > 0) reconnect();
      else for (const el of added) observer.observe(el, OBSERVE);
    },
    untrack(registration) {
      if (release(registration).length > 0) reconnect();
    },
    drain,
  };
}

function sameElements(a: readonly Element[], b: readonly Element[]): boolean {
  return a.length === b.length && a.every((el, i) => el === b[i]);
}

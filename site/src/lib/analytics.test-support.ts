/**
 * Shared setup for the analytics suites (`analytics-*.test.ts`). `setupAnalyticsHarness`
 * gives every case a fresh analytics module and a fresh real posthog-js instance, kept
 * offline through the pipeline harness, under its own key; the helpers drive pages,
 * consent and clicks the way a visitor would. `fakeSdk` stands in for posthog-js
 * where a test needs to control when the SDK loads.
 */

import type { PostHog } from "posthog-js";
import posthog from "posthog-js";
import { afterEach, beforeEach, vi } from "vitest";
import { createPostHogPipeline, type PostHogPipeline } from "../../tests/helpers/posthog-pipeline";
import type * as AnalyticsModule from "./analytics";
import type { Consent, ConsentStore } from "./analytics";
import type { EventName } from "./events";

// A test-only event name, so these tests don't depend on the site's catalog.
export const testEvent = "test_event_captured" as EventName;

// Persistence and stored consent are keyed by the token, so each test gets its own.
let keyCounter = 0;
export let key = "";
export let analytics: typeof AnalyticsModule;
export let pipeline: PostHogPipeline;
let storedBefore: Set<string>;
const pipelines: PostHogPipeline[] = [];

/** Register cleanup before loading the SDK, even if initialization or an assertion fails. */
export function openPipeline(options?: Parameters<typeof createPostHogPipeline>[1]) {
  const live = createPostHogPipeline(posthog, options);
  pipelines.push(live);
  return live;
}

function storageNames(): string[] {
  const cookies = document.cookie
    .split(";")
    .map((c) => c.split("=")[0]?.trim() ?? "")
    .filter((name) => name !== "")
    .map((name) => `cookie:${name}`);
  const local = Object.keys(localStorage).map((name) => `localStorage:${name}`);
  const session = Object.keys(sessionStorage).map((name) => `sessionStorage:${name}`);
  return [...cookies, ...local, ...session];
}

// Cookie, localStorage and sessionStorage names that appeared since the test started,
// after PostHog's debounced persistence save has been forced through.
export function newStorage(live: PostHogPipeline = pipeline): string[] {
  live.posthog().persistence?.flush();
  live.posthog().sessionPersistence?.flush();
  return storageNames()
    .filter((name) => !storedBefore.has(name))
    .sort();
}

/**
 * Registers the per-case setup in the calling file's root scope: a fresh analytics
 * module, key and pipeline before each case; timers, the SDK, web storage and mocks
 * restored after it.
 */
export function setupAnalyticsHarness(): void {
  beforeEach(async () => {
    vi.resetModules();
    analytics = await import("./analytics");
    key = `phc_test_${++keyCounter}`;
    pipeline = openPipeline();
    storedBefore = new Set(storageNames());
  });

  afterEach(() => {
    vi.useRealTimers();
    for (const live of pipelines.splice(0).reverse()) live.shutdown();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });
}

export function start(config: Omit<AnalyticsModule.AnalyticsConfig, "key" | "site"> = {}) {
  return analytics.initAnalytics({ key, site: "openchart", ...config }, pipeline.load);
}

// posthog-js captures the initial $pageview on a timer after loaded.
export function firstPageview(live: PostHogPipeline = pipeline) {
  return vi.waitFor(() => live.onlyEvent("$pageview"), { timeout: 10_000 });
}

// The next page in the same tab: the first page unloads (keeping its storage), then a
// fresh module loads with the same key. On a sibling *.steamfield.io site the
// .steamfield.io cookies come along, but the other origin's web storage doesn't.
export async function nextPage(consent: ConsentStore | undefined, { siblingSite = false } = {}) {
  pipeline.leavePage();
  if (siblingSite) {
    localStorage.clear();
    sessionStorage.clear();
  }
  vi.resetModules();
  analytics = await import("./analytics");
  const next = openPipeline();
  await analytics.initAnalytics({ key, site: "openchart", consent }, next.load);
  return next;
}

// A minimal store with the shape @steamfield/ui/consent's createConsentStore returns.
export function consentStore(initial: Consent = null) {
  let state = initial;
  const listeners = new Set<() => void>();
  const store: ConsentStore & { set(next: Consent): void } = {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (next) => {
      state = next;
      for (const listener of listeners) listener();
    },
  };
  return store;
}

// A click posthog-js's heatmaps and autocapture both accept: a real element, coordinates.
export function clickOn(element: Element) {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 12, clientY: 34 }));
}

// Heatmaps buffer clicks and send them as one $$heatmap event when they flush, which
// they also do when the page unloads.
export function flushHeatmaps() {
  window.dispatchEvent(new Event("beforeunload"));
}

// Elements without attributes: posthog-js walks an element's attributes with for...in, and
// happy-dom's NamedNodeMap yields entries that aren't attributes, so autocapture throws on
// any element that has one. Real browsers don't; the attribute-free page avoids it.
export function page() {
  document.body.innerHTML = "<form><input /><button>Search</button></form>";
  const button = document.querySelector("button");
  const input = document.querySelector("input");
  if (!button || !input) throw new Error("the test page didn't render");
  input.value = "chart with a secret plan";
  return { button, input };
}

/**
 * An SDK that records `capture` calls and loads on cue: `load` resolves at once, but
 * the SDK's `loaded` callback (which flushes the queue) runs only when the test calls
 * `fireLoaded()`.
 */
export function fakeSdk() {
  const calls: unknown[][] = [];
  let loaded: (() => void) | undefined;
  const instance = {
    capture: (...args: unknown[]) => calls.push(["capture", ...args]),
  } as unknown as PostHog;
  const init = (_key: string, config: { loaded: (p: PostHog) => void }) => {
    loaded = () => config.loaded(instance);
    return instance;
  };
  const load = vi.fn(async () => ({ default: { init } as unknown as PostHog }));
  return { calls, load, fireLoaded: () => loaded?.() };
}

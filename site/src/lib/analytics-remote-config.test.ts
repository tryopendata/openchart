/**
 * Analytics when the project's remote config turns every PostHog feature on, against the
 * installed posthog-js and its recorder bundle, kept offline through the pipeline harness:
 * consent still decides recording and heatmaps, and nothing else is fetched or patched.
 * @vitest-environment happy-dom
 */

import posthog from "posthog-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPostHogPipeline, type PostHogPipeline } from "../../tests/helpers/posthog-pipeline";
import { everythingOn } from "../../tests/helpers/posthog-remote-config";
import type { ConsentStore } from "./analytics";
import {
  analytics,
  clickOn,
  consentStore,
  firstPageview,
  flushHeatmaps,
  key,
  newStorage,
  page,
  setupAnalyticsHarness,
} from "./analytics.test-support";

setupAnalyticsHarness();

// happy-dom's settings for this window; the cast stays in this test.
type IframeSettings = {
  disableIframePageLoading: boolean;
  enableIframePageLoading: boolean;
};
function happyDOMSettings(): IframeSettings {
  return (window as unknown as { happyDOM: { settings: IframeSettings } }).happyDOM.settings;
}
const iframeDefaults = { ...happyDOMSettings() };

// The pageshow a browser fires for a page restored from the back-forward cache.
function restored() {
  const event = new Event("pageshow");
  Object.defineProperty(event, "persisted", { value: true });
  return event;
}

describe("when the project's remote config turns everything on", () => {
  let live: PostHogPipeline;

  beforeEach(async () => {
    // rrweb's polyfill reads window.DOMTokenList, which happy-dom lists but leaves undefined.
    vi.stubGlobal("DOMTokenList", document.createElement("div").classList.constructor);
    // The recorder bundle, so posthog-js needn't fetch it from the CDN.
    await import("posthog-js/dist/posthog-recorder");
    // rrweb makes an about:blank iframe for clean copies of built-ins, which happy-dom
    // refuses (and reports) unless iframe page loading is on; about:blank fetches nothing.
    Object.assign(happyDOMSettings(), {
      disableIframePageLoading: false,
      enableIframePageLoading: true,
    });
    live = createPostHogPipeline(posthog, { remoteConfig: everythingOn });
  });

  afterEach(() => {
    live.shutdown();
    Object.assign(happyDOMSettings(), iframeDefaults);
  });

  async function startLive(consent: ConsentStore) {
    await analytics.initAnalytics({ key, site: "openchart", consent }, live.load);
    await firstPageview(live);
    return live.posthog();
  }

  it("loads remote config as JSON without executable config.js", async () => {
    await startLive(consentStore());
    expect(live.requests().some((url) => url.includes(`/array/${key}/config`))).toBe(true);
    expect(live.scripts()).not.toContain("remote-config");
  });

  it("keeps heatmaps, recording and dead clicks off before consent", async () => {
    const sdk = await startLive(consentStore());
    const { button } = page();
    clickOn(button);
    flushHeatmaps();
    expect(live.captured("$$heatmap")).toEqual([]);
    expect(sdk.sessionRecordingStarted()).toBe(false);
    expect(sdk.deadClicksAutocapture?.isEnabled(sdk.deadClicksAutocapture)).toBe(false);
    expect(newStorage(live)).toEqual([]);
  });

  it("keeps exception capture, surveys, conversations, product tours and console logs off", async () => {
    const sdk = await startLive(consentStore("granted"));
    expect(sdk.exceptionObserver?.isEnabled).toBe(false);
    expect(sdk.deadClicksAutocapture?.isEnabled(sdk.deadClicksAutocapture)).toBe(false);
    // Each of these is a script from PostHog's CDN; none is even asked for.
    expect(
      live.scripts().filter((name) => /exception|surveys|conversations|tours|logs/.test(name)),
    ).toEqual([]);
    expect(
      live.requests().filter((url) => /surveys|conversations|product_tours|logs/.test(url)),
    ).toEqual([]);
  });

  it("starts recording for a stored grant", async () => {
    const sdk = await startLive(consentStore("granted"));
    expect(sdk.sessionRecordingStarted()).toBe(true);
  });

  it("starts recording after accepting", async () => {
    const store = consentStore();
    const sdk = await startLive(store);
    expect(sdk.sessionRecordingStarted()).toBe(false);
    store.set("granted");
    expect(sdk.sessionRecordingStarted()).toBe(true);
  });

  it("doesn't record a visitor who declined", async () => {
    const sdk = await startLive(consentStore("denied"));
    expect(sdk.sessionRecordingStarted()).toBe(false);
  });

  it("stops recording on a withdrawal", async () => {
    const store = consentStore("granted");
    const sdk = await startLive(store);
    store.set("denied");
    expect(sdk.sessionRecordingStarted()).toBe(false);
  });

  it("doesn't patch the console for Logs, before or after Accept", async () => {
    const original = window.console.log;
    const store = consentStore();
    await startLive(store);
    expect(window.console.log).toBe(original);
    store.set("granted");
    // After Accept the recorder wraps the console for console messages in replays, by
    // design; that wrapper is rrweb's, over the original, and nothing wraps it for Logs.
    const wrapped = window.console.log as typeof original & {
      __rrweb_original__?: unknown;
    };
    expect(wrapped === original || wrapped.__rrweb_original__ === original).toBe(true);
    expect(live.scripts().filter((name) => name.includes("logs"))).toEqual([]);
    expect(live.requests().filter((url) => url.includes("logs"))).toEqual([]);
  });

  it("drops heatmap data once PostHog's consent is gone, even with listeners attached", async () => {
    const sdk = await startLive(consentStore("granted"));
    // A decline on a sibling site clears PostHog's shared consent cookie; this page's
    // store and heatmap listeners don't know yet.
    sdk.consent.reset();
    const { button } = page();
    clickOn(button);
    flushHeatmaps();
    expect(live.captured("$$heatmap")).toEqual([]);
  });

  it("stops recording and heatmaps when a page comes back from the cache after a decline elsewhere", async () => {
    const sdk = await startLive(consentStore("granted"));
    expect(sdk.sessionRecordingStarted()).toBe(true);
    sdk.consent.reset();
    window.dispatchEvent(restored());
    expect(sdk.sessionRecordingStarted()).toBe(false);
    expect(sdk.heatmaps?.isEnabled).toBe(false);
    expect(sdk.config.disable_session_recording).toBe(true);
  });

  it("keeps recording when a page comes back from the cache still granted", async () => {
    const sdk = await startLive(consentStore("granted"));
    window.dispatchEvent(restored());
    expect(sdk.sessionRecordingStarted()).toBe(true);
  });

  it("keeps heatmaps on only after accepting", async () => {
    const store = consentStore();
    await startLive(store);
    store.set("granted");
    const { button } = page();
    clickOn(button);
    flushHeatmaps();
    expect(live.onlyEvent("$$heatmap").properties).toMatchObject({
      site: "openchart",
    });
  });
});

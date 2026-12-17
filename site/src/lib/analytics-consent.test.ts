/**
 * Analytics consent against the installed posthog-js, kept offline through the pipeline
 * harness: what each consent state sends and stores, from no key through a choice
 * stored on an earlier visit, a sibling site or another tab.
 * @vitest-environment happy-dom
 */

import { describe, expect, it, vi } from "vitest";
import {
  analytics,
  consentStore,
  firstPageview,
  key,
  newStorage,
  nextPage,
  pipeline,
  setupAnalyticsHarness,
  start,
  testEvent,
} from "./analytics.test-support";

setupAnalyticsHarness();

describe("without a key", () => {
  it("never loads the SDK and every call is a silent no-op", async () => {
    const load = vi.fn(pipeline.load);
    const warn = vi.spyOn(console, "warn");
    await analytics.initAnalytics(
      { key: "", site: "openchart", consent: consentStore("granted") },
      load,
    );
    analytics.track(testEvent);
    expect(load).not.toHaveBeenCalled();
    expect(pipeline.captured()).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("before consent", () => {
  it("events captured before consent are cookieless and carry the site", async () => {
    const init = start({ consent: consentStore() });
    analytics.track(testEvent, { position: 1 });
    await init;
    const pageview = await firstPageview();
    expect(pageview.properties).toMatchObject({
      site: "openchart",
      $cookieless_mode: true,
    });
    expect(pipeline.onlyEvent(testEvent).properties).toMatchObject({
      site: "openchart",
      position: 1,
      $cookieless_mode: true,
    });
  });

  it("stores nothing on the device before consent", async () => {
    await start({ consent: consentStore() });
    await firstPageview();
    analytics.track(testEvent);
    expect(newStorage()).toEqual([]);
  });

  it("stays cookieless without a consent store", async () => {
    await start();
    expect((await firstPageview()).properties).toMatchObject({
      site: "openchart",
      $cookieless_mode: true,
    });
    expect(newStorage()).toEqual([]);
  });
});

describe("following the consent store", () => {
  it("events captured after accepting are not cookieless and keep the site", async () => {
    const store = consentStore();
    await start({ consent: store });
    await firstPageview();
    store.set("granted");
    pipeline.clear();
    analytics.track(testEvent);
    const event = pipeline.onlyEvent(testEvent);
    expect(event.properties.site).toBe("openchart");
    expect(event.properties.$cookieless_mode).not.toBe(true);
    expect(newStorage()).toEqual(
      [
        `cookie:ph_${key}_posthog`,
        `cookie:ph_${key}_posthog_cpm`,
        `cookie:__ph_opt_in_out_${key}`,
        `localStorage:ph_${key}_posthog`,
        `sessionStorage:ph_${key}_posthog`,
        `sessionStorage:ph_${key}_window_id`,
      ].sort(),
    );
  });

  it("events captured after accepting then resetting are cookieless and leave no new storage", async () => {
    const store = consentStore("granted");
    await start({ consent: store });
    await firstPageview();
    store.set(null);
    pipeline.clear();
    analytics.track(testEvent);
    expect(pipeline.onlyEvent(testEvent).properties).toMatchObject({
      site: "openchart",
      $cookieless_mode: true,
    });
    expect(newStorage()).toEqual([]);
  });

  it("events captured after accepting then declining are cookieless and leave no new storage", async () => {
    const store = consentStore("granted");
    await start({ consent: store });
    await firstPageview();
    store.set("denied");
    pipeline.clear();
    analytics.track(testEvent);
    expect(pipeline.onlyEvent(testEvent).properties).toMatchObject({
      site: "openchart",
      $cookieless_mode: true,
    });
    expect(newStorage()).toEqual([]);
  });

  it("a withdrawal with storage throwing still counts the next event cookieless", async () => {
    const store = consentStore("granted");
    await start({ consent: store });
    await firstPageview();
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    const throwing = {
      getItem: blocked,
      setItem: blocked,
      removeItem: blocked,
      clear: blocked,
    };
    // Stubbed globals: happy-dom's Storage proxy can't have a method spied on and restored.
    vi.stubGlobal("sessionStorage", throwing);
    vi.stubGlobal("localStorage", throwing);
    try {
      pipeline.clear();
      expect(() => store.set("denied")).not.toThrow();
      analytics.track(testEvent);
      expect(pipeline.onlyEvent(testEvent).properties).toMatchObject({
        site: "openchart",
        $cookieless_mode: true,
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("declining writes no consent record", async () => {
    const store = consentStore();
    await start({ consent: store });
    await firstPageview();
    store.set("denied");
    analytics.track(testEvent);
    expect(pipeline.onlyEvent(testEvent).properties.$cookieless_mode).toBe(true);
    expect(newStorage()).toEqual([]);
  });
});

describe("a choice stored from an earlier visit", () => {
  it("a stored granted choice counts the first pageview with consent", async () => {
    vi.useFakeTimers();
    await start({ consent: consentStore("granted") });
    // Past posthog-js's deferred initial-pageview timer (1ms). Not runAllTimers: heatmaps,
    // on after Accept, poll on an interval that never runs out.
    await vi.advanceTimersByTimeAsync(100);
    const [pageview, ...more] = pipeline.captured("$pageview");
    expect(more).toEqual([]);
    expect(pageview?.properties.site).toBe("openchart");
    expect(pageview?.properties.$cookieless_mode).not.toBe(true);
  });

  it("a stored granted choice opts in once, not again on the next page", async () => {
    await start({ consent: consentStore("granted") });
    await firstPageview();
    expect(pipeline.captured("$opt_in")).toHaveLength(1);
    const next = await nextPage(consentStore("granted"));
    const pageview = await firstPageview(next);
    expect(next.captured("$opt_in")).toEqual([]);
    expect(pageview.properties.$cookieless_mode).not.toBe(true);
    next.shutdown();
  });

  it("a PostHog grant on the device is cleared when the store is undecided", async () => {
    await start({ consent: consentStore("granted") });
    await firstPageview();
    expect(newStorage()).not.toEqual([]);
    // The next page: the visitor's sf-consent cookie is gone, PostHog's grant isn't.
    const next = await nextPage(consentStore(null));
    const pageview = await firstPageview(next);
    expect(pageview.properties).toMatchObject({
      site: "openchart",
      $cookieless_mode: true,
    });
    expect(next.posthog().get_explicit_consent_status()).toBe("pending");
    expect(newStorage(next)).toEqual([]);
    next.shutdown();
  });

  it("without a store, a grant made on a sibling site is honored", async () => {
    // Nothing reconciles PostHog with sf-consent here, so its shared consent cookie decides.
    // BaseLayout always passes a store, which is what keeps sf-consent in charge.
    await start({ consent: consentStore("granted") });
    await firstPageview();
    const next = await nextPage(undefined, { siblingSite: true });
    const pageview = await firstPageview(next);
    expect(pageview.properties).toMatchObject({ site: "openchart" });
    expect(pageview.properties.$cookieless_mode).not.toBe(true);
    next.shutdown();
  });

  it("a window id left by a tab withdrawn elsewhere is cleared on load", async () => {
    // Consent withdrawn in another tab: PostHog's records are gone, this tab's window id isn't.
    sessionStorage.setItem(`ph_${key}_window_id`, JSON.stringify("window-from-before"));
    await start({ consent: consentStore("denied") });
    await firstPageview();
    expect(newStorage()).toEqual([]);
  });

  it("a visitor who accepted on a sibling site keeps their identity here", async () => {
    await start({ consent: consentStore("granted") });
    const siblingId = (await firstPageview()).properties.distinct_id;
    const next = await nextPage(consentStore("granted"), { siblingSite: true });
    const pageview = await firstPageview(next);
    expect(pageview.properties.distinct_id).toBe(siblingId);
    expect(next.captured("$opt_in")).toEqual([]);
    next.shutdown();
  });
});

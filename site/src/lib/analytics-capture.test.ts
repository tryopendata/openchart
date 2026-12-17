/**
 * What analytics captures with the installed posthog-js, kept offline through the pipeline
 * harness: autocapture, URLs without hashes or playground sources, web vitals, and
 * heatmaps and recording following consent.
 * @vitest-environment happy-dom
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clickOn,
  consentStore,
  firstPageview,
  flushHeatmaps,
  newStorage,
  nextPage,
  page,
  pipeline,
  setupAnalyticsHarness,
  start,
  testEvent,
} from "./analytics.test-support";

setupAnalyticsHarness();

describe("capture features", () => {
  const initialUrl = location.href;
  afterEach(() => {
    if (location.href !== initialUrl) history.replaceState(null, "", initialUrl);
    document.body.innerHTML = "";
  });

  it("autocapture counts clicks for a cookieless visitor without input values", async () => {
    const { button, input } = page();
    await start({ consent: consentStore() });
    await firstPageview();
    input.dispatchEvent(new Event("change", { bubbles: true }));
    clickOn(button);
    const clicks = pipeline.captured("$autocapture");
    expect(clicks.length).toBeGreaterThan(0);
    for (const click of clicks) {
      expect(click.properties).toMatchObject({
        site: "openchart",
        $cookieless_mode: true,
      });
      expect(JSON.stringify(click.properties)).not.toContain("secret plan");
    }
    expect(newStorage()).toEqual([]);
  });

  it("sends page URLs without the hash", async () => {
    await start({ consent: consentStore() });
    await firstPageview();
    pipeline.clear();
    // posthog-js wraps history.pushState only once per window, for the first instance in
    // this file, so the navigation is announced the way Back would be: popstate, which
    // each instance listens for.
    history.pushState(null, "", "/docs/#secret-heading");
    window.dispatchEvent(new PopStateEvent("popstate"));
    const pageview = await vi.waitFor(() => pipeline.onlyEvent("$pageview"), { timeout: 10_000 });
    expect(pageview.properties.$current_url).toBe(`${location.origin}/docs/`);
  });

  it("drops a playground src URL from every URL property, referrers and person properties included", async () => {
    await start({ consent: consentStore() });
    await firstPageview();
    pipeline.clear();
    const shared = `${location.origin}/playground/?src=https://private.example/chart.json&theme=site`;
    pipeline.posthog().capture(testEvent, {
      $referrer: shared,
      $set_once: { $initial_referrer: shared, $initial_current_url: shared },
      other: `${location.origin}/docs/?src=kept`,
    });
    const [event] = pipeline.captured(testEvent);
    expect(JSON.stringify(event?.properties)).not.toContain("private.example");
    expect(event?.properties.$referrer).toBe(`${location.origin}/playground/?theme=site`);
    expect(event?.properties.other).toBe(`${location.origin}/docs/?src=kept`);
  });

  it("drops a playground src URL nested inside a property, as web vitals carry it", async () => {
    await start({ consent: consentStore() });
    await firstPageview();
    pipeline.clear();
    const shared = `${location.origin}/playground/?src=https://private.example/chart.json`;
    // The shape CI caught on $web_vitals: each metric's own object carries the page URL.
    pipeline.posthog().capture(testEvent, {
      $web_vitals_FCP_event: {
        name: "FCP",
        value: 236,
        navigationURL: shared,
        $current_url: shared,
        attribution: { urls: [shared] },
      },
    });
    const [event] = pipeline.captured(testEvent);
    expect(JSON.stringify(event)).not.toContain("private.example");
    const metric = event?.properties.$web_vitals_FCP_event as Record<string, unknown>;
    expect(metric.navigationURL).toBe(`${location.origin}/playground/`);
    expect(metric.value).toBe(236);
  });

  it("drops a playground src URL from the person properties posthog-js puts on the event itself", async () => {
    await start({ consent: consentStore() });
    await firstPageview();
    pipeline.clear();
    const shared = `${location.origin}/playground/?src=https://private.example/chart.json`;
    // posthog-js sends $set and $set_once beside properties, as the browser test saw on
    // a cookieless visit to a ?src= link ($initial_current_url).
    pipeline
      .posthog()
      .capture(
        testEvent,
        {},
        { $set: { $current_url: shared }, $set_once: { $initial_current_url: shared } },
      );
    const [event] = pipeline.captured(testEvent);
    expect(JSON.stringify(event)).not.toContain("private.example");
    expect(event?.$set_once?.$initial_current_url).toBe(`${location.origin}/playground/`);
    expect(event?.$set?.$current_url).toBe(`${location.origin}/playground/`);
  });

  it("drops a playground src URL from the page addresses inside a recording", async () => {
    await start({ consent: consentStore("granted") });
    await firstPageview();
    pipeline.clear();
    const shared = `${location.origin}/playground/?src=https://private.example/chart.json`;
    // The shapes posthog-js's recorder sends: an rrweb Meta event on each full snapshot,
    // and Custom events for $url_changed, beside events that carry no address.
    pipeline.posthog().capture("$snapshot", {
      $snapshot_data: [
        { type: 4, data: { href: shared, width: 800, height: 600 }, timestamp: 1 },
        { type: 5, data: { tag: "$url_changed", payload: { href: shared } }, timestamp: 2 },
        { type: 3, data: { source: 2 }, timestamp: 3 },
      ],
    });
    const [recording] = pipeline.captured("$snapshot");
    expect(JSON.stringify(recording)).not.toContain("private.example");
    expect(recording?.properties.$snapshot_data).toEqual([
      {
        type: 4,
        data: { href: `${location.origin}/playground/`, width: 800, height: 600 },
        timestamp: 1,
      },
      {
        type: 5,
        data: { tag: "$url_changed", payload: { href: `${location.origin}/playground/` } },
        timestamp: 2,
      },
      { type: 3, data: { source: 2 }, timestamp: 3 },
    ]);
  });

  it("web vitals capture is on for every visitor", async () => {
    await start({ consent: consentStore() });
    expect(pipeline.posthog().webVitalsAutocapture?.isEnabled).toBe(true);
  });

  it("heatmaps stay off before consent", async () => {
    const { button } = page();
    await start({ consent: consentStore() });
    await firstPageview();
    clickOn(button);
    flushHeatmaps();
    expect(pipeline.captured("$$heatmap")).toEqual([]);
    expect(newStorage()).toEqual([]);
  });

  it("heatmaps and recording stay off without a consent store", async () => {
    // Nothing reconciles consent here, so this is the init options alone.
    const { button } = page();
    await start();
    await firstPageview();
    clickOn(button);
    flushHeatmaps();
    expect(pipeline.captured("$$heatmap")).toEqual([]);
    expect(pipeline.posthog().config.disable_session_recording).toBe(true);
  });

  it("heatmaps turn on after accepting, with the site", async () => {
    const { button } = page();
    const store = consentStore();
    await start({ consent: store });
    await firstPageview();
    store.set("granted");
    clickOn(button);
    flushHeatmaps();
    expect(pipeline.onlyEvent("$$heatmap").properties).toMatchObject({
      site: "openchart",
    });
  });

  it("heatmaps turn on for a stored grant", async () => {
    const { button } = page();
    await start({ consent: consentStore("granted") });
    await firstPageview();
    clickOn(button);
    flushHeatmaps();
    expect(pipeline.onlyEvent("$$heatmap").properties).toMatchObject({
      site: "openchart",
      $heatmap_data: {
        [location.href]: [{ x: 12, y: 34, target_fixed: false, type: "click" }],
      },
    });
  });

  it("heatmaps and recording turn on again on the next page after accepting", async () => {
    // PostHog already holds the grant there, so nothing changes its consent status.
    await start({ consent: consentStore("granted") });
    await firstPageview();
    const next = await nextPage(consentStore("granted"));
    await firstPageview(next);
    const { button } = page();
    clickOn(button);
    flushHeatmaps();
    expect(next.captured("$$heatmap")).toHaveLength(1);
    expect(next.posthog().config.disable_session_recording).toBe(false);
  });

  it("heatmaps stop after a withdrawal", async () => {
    const { button } = page();
    const store = consentStore("granted");
    await start({ consent: store });
    await firstPageview();
    store.set("denied");
    clickOn(button);
    flushHeatmaps();
    expect(pipeline.captured("$$heatmap")).toEqual([]);
  });

  it("recording is switched on after accepting and off after a withdrawal", async () => {
    const store = consentStore();
    await start({ consent: store });
    await firstPageview();
    const recordingOff = () => pipeline.posthog().config.disable_session_recording;
    expect(recordingOff()).toBe(true);
    store.set("granted");
    expect(recordingOff()).toBe(false);
    store.set("denied");
    expect(recordingOff()).toBe(true);
    store.set("granted");
    store.set(null);
    expect(recordingOff()).toBe(true);
  });

  it("recording is switched on for a stored grant", async () => {
    await start({ consent: consentStore("granted") });
    expect(pipeline.posthog().config.disable_session_recording).toBe(false);
  });
});

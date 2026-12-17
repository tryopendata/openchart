/**
 * How analytics starts posthog-js and where it is wired: the init options and requests,
 * the SDK behavior its site stamp works around, the queue before the SDK loads, and the
 * layout call. Runs the installed posthog-js offline through the pipeline harness.
 * @vitest-environment happy-dom
 */

import posthog from "posthog-js";
import { describe, expect, it, vi } from "vitest";
import { createPostHogPipeline, TEST_DOM_OVERRIDES } from "../../tests/helpers/posthog-pipeline";
import {
  analytics,
  consentStore,
  fakeSdk,
  firstPageview,
  key,
  pipeline,
  setupAnalyticsHarness,
  start,
  testEvent,
} from "./analytics.test-support";

setupAnalyticsHarness();

// The layout's text, read through Vite; empty (and failing below) if the file is missing.
const entry = import.meta.glob<string>("../layouts/BaseLayout.astro", {
  query: "?raw",
  import: "default",
  eager: true,
});
const entrySource = Object.values(entry)[0] ?? "";

describe("init", () => {
  it("initializes with the module's options", async () => {
    await start({ host: "http://127.0.0.1:9" });
    const expected = {
      api_host: "http://127.0.0.1:9",
      defaults: "2026-08-30",
      cookieless_mode: "on_reject",
      opt_out_capturing_by_default: true,
      persistence: "localStorage+cookie",
      cross_subdomain_cookie: true,
      capture_pageview: "history_change",
      disable_capture_url_hashes: true,
      disable_session_recording: true,
      capture_dead_clicks: false,
      capture_heatmaps: false,
      capture_exceptions: false,
      disable_surveys: true,
      disable_conversations: true,
      disable_product_tours: true,
      opt_out_capturing_persistence_type: "cookie",
      autocapture: true,
      capture_performance: { web_vitals: true, network_timing: false },
      session_recording: {
        maskAllInputs: true,
        maskTextSelector: "[data-ph-mask]",
        recordHeaders: false,
        recordBody: false,
      },
      enable_recording_console_log: true,
      advanced_disable_feature_flags: true,
      advanced_disable_feature_flags_on_first_load: true,
    };
    expect(pipeline.initConfig()).toMatchObject(expected);
    expect(pipeline.initConfig()).not.toHaveProperty("advanced_disable_flags");
    expect(pipeline.initConfig().__extensionClasses).toEqual({
      logs: undefined,
    });
    // Scripts from PostHog's CDN (web vitals, the recorder) are allowed in production.
    expect(pipeline.initConfig()).not.toHaveProperty("disable_external_dependency_loading");
  });

  it("leaves only the test DOM's settings to the harness", async () => {
    await start();
    for (const name of Object.keys(TEST_DOM_OVERRIDES)) {
      expect(pipeline.initConfig()).not.toHaveProperty(name);
    }
  });

  it("requests remote config and never /flags", async () => {
    await start({ consent: consentStore("granted") });
    await firstPageview();
    expect(pipeline.requests().some((url) => url.includes(`/array/${key}/config`))).toBe(true);
    expect(pipeline.requests().filter((url) => url.includes("/flags"))).toEqual([]);
  });

  it("never requests /flags when remote config says the project has flags", async () => {
    const live = createPostHogPipeline(posthog, {
      remoteConfig: { hasFeatureFlags: true },
    });
    await analytics.initAnalytics({ key, site: "openchart", consent: consentStore() }, live.load);
    await firstPageview(live);
    expect(live.requests().some((url) => url.includes(`/array/${key}/config`))).toBe(true);
    expect(live.requests().filter((url) => url.includes("/flags"))).toEqual([]);
    live.shutdown();
  });

  it("initializes once across repeated calls", async () => {
    const load = vi.fn(pipeline.load);
    await Promise.all([
      analytics.initAnalytics({ key, site: "openchart" }, load),
      analytics.initAnalytics({ key, site: "openchart" }, load),
    ]);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("posthog-js contract that beforeSend's site stamp works around", () => {
  // These pin the SDK behavior that makes analytics.ts stamp site in before_send.
  beforeEach(async () => {
    const { default: sdk } = await pipeline.load();
    sdk.init(key, {
      cookieless_mode: "on_reject",
      opt_out_capturing_by_default: true,
      persistence: "localStorage+cookie",
      opt_out_capturing_persistence_type: "cookie",
    });
  });

  it("loses properties registered before opt_in_capturing", () => {
    pipeline.posthog().register({ site: "openchart" });
    pipeline.posthog().opt_in_capturing();

    pipeline.posthog().capture("example_viewed");

    expect(pipeline.onlyEvent("example_viewed").properties.site).toBeUndefined();
  });

  it("keeps properties registered after opt_in_capturing", () => {
    pipeline.posthog().opt_in_capturing();
    pipeline.posthog().register({ site: "openchart" });

    pipeline.posthog().capture("example_viewed");

    expect(pipeline.onlyEvent("example_viewed").properties.site).toBe("openchart");
  });
});

describe("the queue", () => {
  it("keeps the first 50 calls made before init, drops the rest and warns once", async () => {
    const sdk = fakeSdk();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const init = analytics.initAnalytics({ key, site: "openchart" }, sdk.load);
    for (let i = 0; i < 60; i++) analytics.track(testEvent, { i });
    await init;
    sdk.fireLoaded();
    expect(sdk.calls).toHaveLength(50);
    expect(sdk.calls.at(-1)).toEqual(["capture", testEvent, { i: 49 }]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("turns analytics off when the SDK fails to load", async () => {
    const blocked = vi.fn(() => Promise.reject(new Error("blocked")));
    const init = analytics.initAnalytics({ key, site: "openchart" }, blocked);
    analytics.track(testEvent, { position: 1 });
    await expect(init).resolves.toBeUndefined();
    analytics.track(testEvent, { position: 2 });
    // A later init starts clean: nothing queued before the failure is replayed.
    const sdk = fakeSdk();
    await analytics.initAnalytics({ key, site: "openchart" }, sdk.load);
    sdk.fireLoaded();
    expect(sdk.calls).toEqual([]);
  });
});

// The module sends nothing until the layout calls it, so check that wiring.
describe("wiring", () => {
  it("BaseLayout.astro calls initAnalytics for the openchart site with the consent store", () => {
    const imported =
      /import\s*\{[^}]*\binitAnalytics\b[^}]*\}\s*from\s*["'][^"']*lib\/analytics["']/;
    expect(entrySource).toMatch(imported);
    expect(entrySource).toMatch(/\binitAnalytics\(\{[^}]*site:\s*"openchart"[^}]*consent/s);
  });
});

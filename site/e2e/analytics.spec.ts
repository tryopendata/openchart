/**
 * Analytics in a real browser: builds the site with a test key pointed at a local
 * PostHog stub (serving remote config with every switch on and posthog-js's own CDN
 * scripts from node_modules), and verifies cookieless behavior, consent-gated
 * recordings and heatmaps, search masking, and cross-site withdrawal. The build, host
 * and stub are in analytics.test-support.ts.
 */

import { test as base, expect, type Page } from "@playwright/test";
import {
  capturePostHog,
  delivery,
  named,
  personUserAgent,
  type Sent,
  withKeyedSite,
} from "./analytics.test-support";

const key = "phc_browser_test";
// Text a visitor types into search; it must not reach a recording or an autocapture event.
const typed = "zebrafish observatory";
const DOC = "/docs/comparison/bar/";

const test = base.extend<object, { siteURL: string }>({
  siteURL: [
    async ({ browserName }, use) => {
      expect(browserName).toBe("chromium");
      await withKeyedSite(key, async (port) => {
        // A name other than localhost: posthog-js never records network requests there.
        await use(`http://openchart.test:${port}`);
      });
    },
    { scope: "worker", timeout: 180_000 },
  ],
});

async function open(page: Page, siteURL: string): Promise<Sent[]> {
  const sent = await capturePostHog(page, key);
  await page.goto(`${siteURL}/`);
  return sent;
}

// The mobile project emulates a phone; one Chromium run covers what this checks.
test.skip(({ isMobile }) => isMobile, "desktop Chromium only");

// No --use-angle=swiftshader: the site draws no WebGL, and starting SwiftShader's GPU
// process held a fresh browser's first frame for seconds, past the first test's waits.
test.use({
  userAgent: personUserAgent,
  launchOptions: { args: ["--host-resolver-rules=MAP openchart.test 127.0.0.1"] },
});

const banner = (page: Page) => page.getByRole("region", { name: "Analytics consent" });

// Opens the real site search dialog and types a query that produces "No results for …"
// in the masked status element, so tests verify real masking on both input and status.
async function searchFor(page: Page, query: string) {
  await page.getByRole("button", { name: "Search" }).click();
  const input = page.getByRole("combobox", { name: "Search the site" });
  await input.fill(query);
  await expect(page.locator("[data-search-status]")).toContainText("No results");
  await page.getByRole("button", { name: "Close" }).click();
}

// Uses the site: runs a search, toggles a landing control, and visits a docs page.
async function useSite(page: Page, siteURL: string) {
  await page.goto(`${siteURL}/`);
  await searchFor(page, typed);
  await page.goto(`${siteURL}${DOC}`);
  // Leaving the page flushes what posthog-js buffers: heatmaps, recordings, web vitals.
  await page.goto(`${siteURL}/`);
}

test("counts a cookieless visitor without recordings or heatmaps, and sends web vitals", async ({
  page,
  siteURL,
}) => {
  const sent = await open(page, siteURL);
  await expect(banner(page)).toBeVisible();
  await useSite(page, siteURL);
  await expect.poll(() => named(sent, "$pageview").length, delivery).toBeGreaterThan(1);
  await expect.poll(() => named(sent, "$web_vitals").length, delivery).toBeGreaterThan(0);
  for (const vitals of named(sent, "$web_vitals")) {
    expect(vitals.properties).toMatchObject({ site: "openchart", $cookieless_mode: true });
  }
  expect(named(sent, "$snapshot")).toEqual([]);
  expect(named(sent, "$$heatmap")).toEqual([]);
});

test("records nothing and keeps no heatmaps after Decline", async ({ page, siteURL }) => {
  const sent = await open(page, siteURL);
  await banner(page).getByRole("button", { name: "Decline" }).click();
  await useSite(page, siteURL);
  await expect.poll(() => named(sent, "$pageview").length, delivery).toBeGreaterThan(1);
  // Web vitals are the last thing a leaving page flushes, so once one arrives, any recording
  // or heatmap that was going to be sent has been too.
  await expect.poll(() => named(sent, "$web_vitals").length, delivery).toBeGreaterThan(0);
  expect(named(sent, "$snapshot")).toEqual([]);
  expect(named(sent, "$$heatmap")).toEqual([]);
});

test("records after Accept, with typed search text masked and no network payloads", async ({
  page,
  siteURL,
}) => {
  const sent = await open(page, siteURL);
  await banner(page).getByRole("button", { name: "Accept" }).click();
  await page.goto(`${siteURL}/`);
  await searchFor(page, typed);
  // Staying on the page: recordings and heatmaps are sent on their own timers.
  await expect.poll(() => named(sent, "$snapshot").length, delivery).toBeGreaterThan(0);
  await expect.poll(() => named(sent, "$$heatmap").length, delivery).toBeGreaterThan(0);
  const recordings = JSON.stringify(named(sent, "$snapshot"));
  expect(recordings).not.toContain(typed.split(" ")[0]);
  // No network plugin at all: neither payloads, headers nor timing are recorded.
  expect(recordings).not.toContain("rrweb/network@1");
  expect(recordings).not.toContain("requestHeaders");
});

test("autocapture counts clicks and sends no typed text", async ({ page, siteURL }) => {
  const sent = await open(page, siteURL);
  await searchFor(page, typed);
  // A link opened in a new tab, so this page and its batches stay.
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Docs", exact: true })
    .click({ modifiers: ["ControlOrMeta"] });
  await expect
    .poll(() => named(sent, "$autocapture").map((click) => click.properties.$el_text), delivery)
    .toEqual(expect.arrayContaining(["Close", "Docs"]));
  for (const click of named(sent, "$autocapture")) {
    expect(click.properties).toMatchObject({
      site: "openchart",
      $cookieless_mode: true,
      $current_url: `${siteURL}/`,
    });
  }
  const link = named(sent, "$autocapture").find((click) => click.properties.$el_text === "Docs");
  expect(link?.properties.$elements_chain).toContain('attr__href="/docs/"');
  // Every event, not only clicks: typed text could ride on any property of any event.
  expect(JSON.stringify(sent)).not.toContain(typed.split(" ")[0]);
});

test("stops after a decline on another steamfield.io site, on the next page load", async ({
  page,
  context,
  siteURL,
}) => {
  const sent = await open(page, siteURL);
  await banner(page).getByRole("button", { name: "Accept" }).click();
  await page.goto(`${siteURL}/`);
  await searchFor(page, typed);
  // Recording, before the decline.
  await expect.poll(() => named(sent, "$snapshot").length, delivery).toBeGreaterThan(0);
  // The sibling's Decline: sf-consent becomes denied and PostHog's consent cookie goes.
  const { hostname } = new URL(siteURL);
  await context.addCookies([{ name: "sf-consent", value: "denied", domain: hostname, path: "/" }]);
  const cookies = await context.cookies();
  await context.clearCookies({ name: `__ph_opt_in_out_${key}` });
  expect(cookies.some((cookie) => cookie.name === `__ph_opt_in_out_${key}`)).toBe(true);
  await page.goto(`${siteURL}${DOC}`);
  await page.goBack();
  // A fresh load: Playwright's Chromium runs with the back-forward cache off, so the
  // restored-page path is covered by the pageshow tests in analytics-remote-config.test.ts instead.
  const since = Date.now();
  await searchFor(page, typed);
  await page.goto(`${siteURL}${DOC}`);
  await expect.poll(() => named(sent, "$pageview", since).length, delivery).toBeGreaterThan(0);
  // The flush sentinel: see the Decline test above.
  await expect.poll(() => named(sent, "$web_vitals", since).length, delivery).toBeGreaterThan(0);
  expect(named(sent, "$snapshot", since)).toEqual([]);
  expect(named(sent, "$$heatmap", since)).toEqual([]);
});

/** The pageviews sent from the playground, with or without a query or fragment. */
const playgroundViews = (sent: Sent[]) =>
  named(sent, "$pageview").filter((view) =>
    String(view.properties.$current_url).includes("/playground/"),
  );

test("a minute of fragment rewrites on the playground sends one pageview", async ({
  page,
  siteURL,
}) => {
  const sent = await open(page, siteURL);
  await page.goto(`${siteURL}/playground/`);
  // Wait on the playground's own pageview: the home page that open() loaded may be left
  // before posthog-js starts there, so it can send none.
  await expect.poll(() => playgroundViews(sent).length, delivery).toBeGreaterThan(0);
  // The playground rewrites the address bar with replaceState as the text changes.
  for (let edit = 0; edit < 5; edit++) {
    await page.evaluate((n) => history.replaceState(null, "", `#spec=edit${n}`), edit);
  }
  await page.goto(`${siteURL}/`);
  // The flush sentinel: web vitals are sent as the page unloads.
  await expect.poll(() => named(sent, "$web_vitals").length, delivery).toBeGreaterThan(0);
  expect(playgroundViews(sent)).toHaveLength(1);
});

test("playground events carry the URL without its src parameter", async ({ page, siteURL }) => {
  const sent = await open(page, siteURL);
  const privateSource = encodeURIComponent("https://private.example/spec.json?token=abc");
  await page.goto(`${siteURL}/playground/?src=${privateSource}`);
  // Wait on the playground's own pageview: the home page that open() loaded may be left
  // before posthog-js starts there, so it can send none.
  await expect.poll(() => playgroundViews(sent).length, delivery).toBeGreaterThan(0);
  await page.goto(`${siteURL}/`);
  await expect.poll(() => named(sent, "$web_vitals").length, delivery).toBeGreaterThan(0);
  const playgroundEvents = sent.filter((item) =>
    String(item.properties.$current_url).includes("/playground/"),
  );
  expect(playgroundEvents.length).toBeGreaterThan(0);
  expect(JSON.stringify(sent)).not.toContain("private.example");
  for (const item of playgroundEvents) {
    expect(item.properties.$current_url).toBe(`${siteURL}/playground/`);
  }
});

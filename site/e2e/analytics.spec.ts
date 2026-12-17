/**
 * Analytics in a real browser: builds the site with a test key pointed at a local
 * PostHog stub (serving remote config with every switch on and posthog-js's own CDN
 * scripts from node_modules), and verifies cookieless behavior, consent-gated
 * recordings and heatmaps, search masking, and cross-site withdrawal.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { test as base, expect, type Page, type Route } from "@playwright/test";
import { everythingOn } from "../tests/helpers/posthog-remote-config";

const key = "phc_browser_test";
const host = "https://posthog.test";
// Text a visitor types into search; it must not reach a recording or an autocapture event.
const typed = "zebrafish observatory";
const siteDir = fileURLToPath(new URL("../", import.meta.url));
// posthog-js is hoisted to the workspace root node_modules, so resolve it.
const posthogDist = join(
  dirname(createRequire(import.meta.url).resolve("posthog-js/package.json")),
  "dist",
);
const DOC = "/docs/comparison/bar/";

// The project's remote config with everything on, sent uncompressed so the test can
// read what posthog-js sends.
const remoteConfig = { ...everythingOn, supportedCompression: [] };

type Sent = { event: string; properties: Record<string, unknown>; at: number };

const person =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".json": "application/json",
  ".txt": "text/plain",
  ".xml": "application/xml",
  ".pf_fragment": "application/octet-stream",
  ".pf_index": "application/octet-stream",
  ".pf_meta": "application/octet-stream",
  ".pagefind": "application/octet-stream",
};

// A static host for the build, serving directories by their index.html, as Pages does.
async function serve(root: string) {
  const server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname));
    let file = join(root, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!file.startsWith(root) || !existsSync(file)) {
      response.writeHead(404, { "content-type": "text/html" });
      response.end(readFileSync(join(root, "404.html")));
      return;
    }
    response.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
    response.end(readFileSync(file));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { port, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

const test = base.extend<object, { siteURL: string }>({
  siteURL: [
    async ({ browserName }, use) => {
      expect(browserName).toBe("chromium");
      const out = mkdtempSync(join(tmpdir(), "openchart-analytics-browser-"));
      let server: Awaited<ReturnType<typeof serve>> | undefined;
      try {
        const build = spawnSync("bunx", ["--no-install", "astro", "build", "--outDir", out], {
          cwd: siteDir,
          encoding: "utf8",
          env: { ...process.env, PUBLIC_POSTHOG_KEY: key, PUBLIC_POSTHOG_HOST: host },
        });
        expect(build.status, build.stderr).toBe(0);
        server = await serve(out);
        // A name other than localhost: posthog-js never records network requests there.
        await use(`http://openchart.test:${server.port}`);
      } finally {
        await server?.close();
        rmSync(out, { recursive: true, force: true });
      }
    },
    { scope: "worker", timeout: 180_000 },
  ],
});

// posthog-js posts JSON, gzipped until remote config says otherwise, or (by beacon on
// unload) a form field `data` holding base64 JSON. The JSON is a batch
// (`{ api_key, batch }`), a list or a single event.
function eventsIn(body: Buffer): Omit<Sent, "at">[] {
  const gunzipped = (bytes: Buffer) =>
    bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes;
  let text = gunzipped(body).toString("utf8");
  if (text.startsWith("data=")) {
    const data = new URLSearchParams(text).get("data") ?? "";
    text = gunzipped(Buffer.from(data, "base64")).toString("utf8");
  }
  const payload: unknown = JSON.parse(text);
  const batch =
    typeof payload === "object" && payload !== null && "batch" in payload ? payload.batch : payload;
  const list = Array.isArray(batch) ? batch : [batch];
  return list.filter(
    (item): item is Omit<Sent, "at"> =>
      typeof item === "object" && item !== null && "event" in item && "properties" in item,
  );
}

async function servePostHog(route: Route, sent: Sent[]) {
  const url = new URL(route.request().url());
  if (url.pathname === `/array/${key}/config.js`) {
    // What PostHog's CDN serves: the config, assigned for posthog-js to pick up.
    return route.fulfill({
      contentType: "application/javascript",
      body: `window._POSTHOG_REMOTE_CONFIG = window._POSTHOG_REMOTE_CONFIG || {};
window._POSTHOG_REMOTE_CONFIG[${JSON.stringify(key)}] = { config: ${JSON.stringify(remoteConfig)}, siteApps: [] };`,
    });
  }
  if (url.pathname === `/array/${key}/config`) return route.fulfill({ json: remoteConfig });
  if (url.pathname.startsWith("/static/")) {
    // posthog-js's own scripts (the recorder, web vitals, heatmaps' dead clicks) from
    // the installed package, as PostHog's CDN would serve them for this version.
    const file = join(posthogDist, basename(url.pathname));
    if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: "application/javascript", body: readFileSync(file) });
  }
  const body = route.request().postDataBuffer();
  for (const event of body?.length ? eventsIn(body) : []) sent.push({ ...event, at: Date.now() });
  return route.fulfill({ json: { status: 1 } });
}

async function open(page: Page, siteURL: string) {
  const sent: Sent[] = [];
  // posthog-js drops every event from a browser that looks automated (navigator.webdriver,
  // a HeadlessChrome brand), which is right for bots; this browser stands in for a person.
  // On the context, so a tab a click opens isn't dropped as a bot either.
  await page.context().addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
    Object.defineProperty(navigator, "userAgentData", { get: () => undefined });
  });
  // On the context, so a page's last batch, sent as it unloads, is caught too.
  await page.context().route(`${host}/**`, (route) => servePostHog(route, sent));
  await page.goto(`${siteURL}/`);
  return sent;
}

// The mobile project emulates a phone; one Chromium run covers what this checks.
test.skip(({ isMobile }) => isMobile, "desktop Chromium only");

test.use({
  userAgent: person,
  launchOptions: {
    args: ["--use-angle=swiftshader", "--host-resolver-rules=MAP openchart.test 127.0.0.1"],
  },
});

// posthog-js sends in batches every few seconds, and buffers web vitals for longer.
const delivery = { timeout: 15_000 };

const banner = (page: Page) => page.getByRole("region", { name: "Analytics consent" });
const named = (sent: Sent[], event: string, since = 0) =>
  sent.filter((item) => item.event === event && item.at >= since);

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

test("a minute of fragment rewrites on the playground sends one pageview", async ({
  page,
  siteURL,
}) => {
  const sent = await open(page, siteURL);
  await page.goto(`${siteURL}/playground/`);
  await expect.poll(() => named(sent, "$pageview").length, delivery).toBeGreaterThan(1);
  // The playground rewrites the address bar with replaceState as the text changes.
  for (let edit = 0; edit < 5; edit++) {
    await page.evaluate((n) => history.replaceState(null, "", `#spec=edit${n}`), edit);
  }
  await page.goto(`${siteURL}/`);
  // The flush sentinel: web vitals are sent as the page unloads.
  await expect.poll(() => named(sent, "$web_vitals").length, delivery).toBeGreaterThan(0);
  const playgroundViews = named(sent, "$pageview").filter((view) =>
    String(view.properties.$current_url).includes("/playground/"),
  );
  expect(playgroundViews).toHaveLength(1);
});

test("playground events carry the URL without its src parameter", async ({ page, siteURL }) => {
  const sent = await open(page, siteURL);
  const privateSource = encodeURIComponent("https://private.example/spec.json?token=abc");
  await page.goto(`${siteURL}/playground/?src=${privateSource}`);
  await expect.poll(() => named(sent, "$pageview").length, delivery).toBeGreaterThan(1);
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

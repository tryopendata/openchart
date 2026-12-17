/**
 * What the two analytics browser specs (analytics.spec.ts and
 * playground-analytics.spec.ts) share: a site build keyed to a local PostHog
 * stub, a static host for it, and the stub, which serves remote config with
 * every switch on and posthog-js's own CDN scripts from node_modules, and
 * records every event posthog-js sends. Each spec keeps its own key, origin,
 * extra routes and assertions. A spec file can't import another's fixtures
 * without running its tests, so the machinery lives here.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { basename, dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { expect, type Page, type Route } from "@playwright/test";
import { everythingOn } from "../tests/helpers/posthog-remote-config";

/** Where the keyed builds send events; the stub answers for it. */
export const posthogHost = "https://posthog.test";

/** A desktop Chrome user agent: posthog-js drops a HeadlessChrome one as a bot. */
export const personUserAgent =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** One event posthog-js sent, and when the stub received it. */
export type Sent = { event: string; properties: Record<string, unknown>; at: number };

/** posthog-js sends in batches every few seconds, and buffers web vitals for longer. */
export const delivery = { timeout: 15_000 };

/** The events named `event` that arrived at or after `since`. */
export const named = (sent: Sent[], event: string, since = 0) =>
  sent.filter((item) => item.event === event && item.at >= since);

// This file sits in site/e2e/, so the site is its parent, wherever Playwright runs from.
const siteDir = fileURLToPath(new URL("../", import.meta.url));
// posthog-js is hoisted to the workspace root node_modules, so resolve it.
const posthogDist = join(
  dirname(createRequire(import.meta.url).resolve("posthog-js/package.json")),
  "dist",
);

// The project's remote config with everything on, sent uncompressed so the test can
// read what posthog-js sends.
const remoteConfig = { ...everythingOn, supportedCompression: [] };

const contentTypes: Record<string, string> = {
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

/** A static host for the build that serves directories by their index.html, as Pages does. */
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
    const type = contentTypes[extname(file)] ?? "application/octet-stream";
    response.writeHead(200, { "content-type": type });
    response.end(readFileSync(file));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  return { port, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

/**
 * Builds the site with `key` pointed at the PostHog stub into a temporary
 * directory, serves it on a free loopback port, and runs `use` with that port.
 * The server and the build are removed afterwards, whether or not anything threw.
 */
export async function withKeyedSite(
  key: string,
  use: (port: number) => Promise<void>,
): Promise<void> {
  // Astro renames assets into outDir, so it must share a filesystem with the build.
  const out = mkdtempSync(join(siteDir, "..", ".site-probe-analytics-"));
  try {
    const build = spawnSync("bunx", ["--no-install", "astro", "build", "--outDir", out], {
      cwd: siteDir,
      timeout: 150_000,
      encoding: "utf8",
      env: { ...process.env, PUBLIC_POSTHOG_KEY: key, PUBLIC_POSTHOG_HOST: posthogHost },
    });
    // A build that never started (bunx missing, output past the buffer) has no status to read.
    if (build.error) throw build.error;
    expect(build.status, build.stderr).toBe(0);
    const server = await serve(out);
    try {
      await use(server.port);
    } finally {
      await server.close();
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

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

/** Answers PostHog's config and script requests for `key` and records every captured event. */
async function servePostHog(route: Route, key: string, sent: Sent[]) {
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

/**
 * Starts recording what a build keyed to `key` sends to PostHog, in a browser
 * posthog-js won't drop as a bot. Returns the list the events arrive in.
 */
export async function capturePostHog(page: Page, key: string): Promise<Sent[]> {
  const sent: Sent[] = [];
  // posthog-js drops every event from a browser that looks automated (navigator.webdriver,
  // a HeadlessChrome brand), which is right for bots; this browser stands in for a person.
  // On the context, so a tab a click opens isn't dropped as a bot either.
  await page.context().addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
    Object.defineProperty(navigator, "userAgentData", { get: () => undefined });
  });
  // On the context, so a page's last batch, sent as it unloads, is caught too.
  await page.context().route(`${posthogHost}/**`, (route) => servePostHog(route, key, sent));
  return sent;
}

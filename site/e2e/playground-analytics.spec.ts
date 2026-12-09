/**
 * The playground's usage events in a real browser: builds the site with a test
 * PostHog key pointed at a local stub, captures every event posthog-js sends,
 * and checks `playground_opened`, `playground_rendered`, `playground_problem`
 * and `playground_link_copied` go out as often as the catalog says, with only
 * the source, spec kind or problem code, and never spec text, data or the
 * `?src=` URL. The keyed build and the PostHog stub follow `analytics.spec.ts`;
 * a spec file can't import another's fixtures without running its tests.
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
import { jsonLink, lineSpecText, PLAYGROUND } from "../src/pages/fixtures/playground/_links";
import { everythingOn } from "../tests/helpers/posthog-remote-config";
import { fillEditor } from "./playground-editor";

const key = "phc_playground_test";
const host = "https://posthog.test";
const siteDir = fileURLToPath(new URL("../", import.meta.url));
const posthogDist = join(
  dirname(createRequire(import.meta.url).resolve("posthog-js/package.json")),
  "dist",
);
const remoteConfig = { ...everythingOn, supportedCompression: [] };
const SOURCE_PATH = "/fixtures/playground/line.json";

type Sent = { event: string; properties: Record<string, unknown> };

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".json": "application/json",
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
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { port, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

const test = base.extend<object, { siteURL: string }>({
  siteURL: [
    async ({ browserName }, use) => {
      expect(browserName).toBe("chromium");
      const out = mkdtempSync(join(tmpdir(), "openchart-playground-analytics-"));
      let server: Awaited<ReturnType<typeof serve>> | undefined;
      try {
        const build = spawnSync("bunx", ["--no-install", "astro", "build", "--outDir", out], {
          cwd: siteDir,
          encoding: "utf8",
          env: { ...process.env, PUBLIC_POSTHOG_KEY: key, PUBLIC_POSTHOG_HOST: host },
        });
        expect(build.status, build.stderr).toBe(0);
        server = await serve(out);
        // Loopback, so the page is a secure context and Copy link can reach the clipboard.
        await use(`http://127.0.0.1:${server.port}`);
      } finally {
        await server?.close();
        rmSync(out, { recursive: true, force: true });
      }
    },
    { scope: "worker", timeout: 180_000 },
  ],
});

/** The events in one posthog-js request body: gzipped or not, a batch, a list or one event. */
function eventsIn(body: Buffer): Sent[] {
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
    (item): item is Sent =>
      typeof item === "object" && item !== null && "event" in item && "properties" in item,
  );
}

/** Answers PostHog's config and script requests and records every captured event. */
async function servePostHog(route: Route, sent: Sent[]) {
  const url = new URL(route.request().url());
  if (url.pathname === `/array/${key}/config.js`) {
    return route.fulfill({
      contentType: "application/javascript",
      body: `window._POSTHOG_REMOTE_CONFIG = window._POSTHOG_REMOTE_CONFIG || {};
window._POSTHOG_REMOTE_CONFIG[${JSON.stringify(key)}] = { config: ${JSON.stringify(remoteConfig)}, siteApps: [] };`,
    });
  }
  if (url.pathname === `/array/${key}/config`) return route.fulfill({ json: remoteConfig });
  if (url.pathname.startsWith("/static/")) {
    const file = join(posthogDist, basename(url.pathname));
    if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: "application/javascript", body: readFileSync(file) });
  }
  const body = route.request().postDataBuffer();
  if (body?.length) sent.push(...eventsIn(body));
  return route.fulfill({ json: { status: 1 } });
}

/** Starts capturing PostHog traffic for a browser that posthog-js won't drop as a bot. */
async function captureEvents(page: Page): Promise<Sent[]> {
  const sent: Sent[] = [];
  await page.context().addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
    Object.defineProperty(navigator, "userAgentData", { get: () => undefined });
  });
  await page.context().route(`${host}/**`, (route) => servePostHog(route, sent));
  await page.context().route("https://api.github.com/**", (route) =>
    route.fulfill({
      json: { stargazers_count: 0 },
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  return sent;
}

const named = (sent: Sent[], event: string) => sent.filter((item) => item.event === event);
const playgroundEvents = (sent: Sent[]) =>
  sent.filter((item) => item.event.startsWith("playground_"));
// posthog-js sends in batches every few seconds. A batch still queued when the page
// unloads isn't reliably sent, so each test waits on the page for its last event.
const delivery = { timeout: 15_000 };
const stage = (page: Page) => page.locator("[data-playground-stage]");
const problem = (page: Page, code: string) =>
  page.locator(`[data-playground-problems] [data-problem-code="${code}"]`).first();

/** Waits until `event` has arrived `count` times in all. */
async function delivered(sent: Sent[], event: string, count = 1) {
  await expect.poll(() => named(sent, event).length, delivery).toBeGreaterThanOrEqual(count);
}

test.use({
  userAgent:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  launchOptions: { args: ["--use-angle=swiftshader"] },
});

test("a playground visit reports its source, first render, each problem code once and a copied link, and nothing of the spec", async ({
  page,
  context,
  siteURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const sent = await captureEvents(page);
  await page.goto(`${siteURL}${PLAYGROUND}?src=${encodeURIComponent(SOURCE_PATH)}`);
  await expect(stage(page)).toContainText("Fixture source line");

  // More renders, and the same problem code three times over different mistakes.
  await fillEditor(page, lineSpecText("Second render title"));
  await expect(stage(page)).toContainText("Second render title");
  await fillEditor(page, "{ broken");
  await expect(problem(page, "JSON_SYNTAX")).toBeVisible();
  await fillEditor(page, lineSpecText("Third render title"));
  await expect(stage(page)).toContainText("Third render title");
  await fillEditor(page, '{ "mark": "line", }');
  await expect(problem(page, "JSON_SYNTAX")).toBeVisible();
  await fillEditor(page, "[1, 2");
  await expect(problem(page, "JSON_SYNTAX")).toBeVisible();
  await fillEditor(page, lineSpecText("Missing column title", "valeu"));
  await expect(problem(page, "DATA_FIELD_MISSING")).toBeVisible();
  await fillEditor(page, lineSpecText("Copied title"));
  await expect(stage(page)).toContainText("Copied title");
  await page.locator('button[data-action="copy-link"]').click();
  await expect(page.locator("[data-playground-share-status]")).toHaveText("Link copied.");

  // Batches go out in capture order, so once the copy arrives every earlier event has too.
  await delivered(sent, "playground_link_copied");
  const reported = playgroundEvents(sent).map(({ event, properties }) => ({
    event,
    source: properties.source,
    kind: properties.kind,
    code: properties.code,
  }));
  expect(reported).toEqual([
    { event: "playground_opened", source: "src", kind: undefined, code: undefined },
    { event: "playground_rendered", source: undefined, kind: "chart", code: undefined },
    { event: "playground_problem", source: undefined, kind: undefined, code: "JSON_SYNTAX" },
    { event: "playground_problem", source: undefined, kind: undefined, code: "DATA_FIELD_MISSING" },
    { event: "playground_link_copied", source: undefined, kind: undefined, code: undefined },
  ]);
  for (const item of playgroundEvents(sent)) {
    expect(item.properties).toMatchObject({ site: "openchart" });
  }
  // Every event, not only the playground's: spec text, data and the source URL never leave.
  const everything = JSON.stringify(sent);
  for (const secret of [
    "Fixture source line",
    "render title",
    "Copied title",
    "valeu",
    "2021-01-01",
  ]) {
    expect(everything).not.toContain(secret);
  }
  expect(everything).not.toContain(SOURCE_PATH);
  expect(everything).not.toContain(encodeURIComponent(SOURCE_PATH));
  expect(everything).not.toContain("#spec=");
});

test("clicks in the editor, chart and problems autocapture nothing of the spec, the Report link included", async ({
  page,
  context,
  siteURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // The stage's mount fails once this flag is set, so the problems list offers "Report this".
  await page.addInitScript(() => {
    const flags = window as unknown as { __breakMount: boolean };
    flags.__breakMount = false;
    const observe = ResizeObserver.prototype.observe;
    ResizeObserver.prototype.observe = function (target, options) {
      if (flags.__breakMount && target.closest("[data-playground-stage]")) {
        throw new Error("observer refused the stage");
      }
      return observe.call(this, target, options);
    };
  });
  await context.route("https://github.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>issue</title>" }),
  );
  const sent = await captureEvents(page);
  await page.goto(`${siteURL}${PLAYGROUND}`);

  await fillEditor(page, lineSpecText("Clicked chart title"));
  await stage(page).getByText("Clicked chart title").first().click();
  await fillEditor(page, lineSpecText("Clicked problem title", "valeu"));
  await problem(page, "DATA_FIELD_MISSING").click();

  await fillEditor(page, lineSpecText("Mounted before the break"));
  await expect(stage(page)).toContainText("Mounted before the break");
  await page.evaluate(() => {
    (window as unknown as { __breakMount: boolean }).__breakMount = true;
  });
  await fillEditor(page, lineSpecText("Reported title"));
  const report = problem(page, "MOUNT_FAILED").getByRole("link", { name: "Report this" });
  await expect
    .poll(async () => decodeURIComponent((await report.getAttribute("href")) ?? ""))
    .toContain("/playground/#spec=");
  const issue = context.waitForEvent("page");
  await report.click();
  await (await issue).close();
  // The issue tab may leave this page unfocused, and the clipboard refuses a page without
  // focus. CI once saw no playground_link_copied here; the note below says which side failed.
  await page.bringToFront();

  // A click outside the panes is captured, so autocapture is on and its batch is the sync point.
  await page.locator('button[data-action="copy-link"]').click();
  await expect(page.locator("[data-playground-share-status]")).toHaveText("Link copied.");
  await delivered(sent, "playground_link_copied");
  await expect.poll(() => named(sent, "$autocapture").length, delivery).toBeGreaterThanOrEqual(1);
  const everything = JSON.stringify(sent);
  for (const secret of [
    "Clicked chart title",
    "Clicked problem title",
    "Reported title",
    "valeu",
  ]) {
    expect(everything).not.toContain(secret);
  }
  expect(everything).not.toContain("Report this");
  expect(everything).not.toMatch(/spec(=|%3D)/i);
});

test("each load reports once: the spec kind of its first render, and a broken link's code", async ({
  page,
  siteURL,
}) => {
  const sent = await captureEvents(page);
  const table = {
    type: "table",
    data: [{ city: "Oslo", people: 709000 }],
    columns: [{ key: "city" }, { key: "people" }],
  };
  await page.goto(`${siteURL}${jsonLink(JSON.stringify(table))}`);
  await expect(stage(page)).toContainText("Oslo");
  await delivered(sent, "playground_rendered");
  // Away and back, so the broken link is a fresh load rather than a fragment change.
  await page.goto(`${siteURL}/`);
  await page.goto(`${siteURL}${PLAYGROUND}#spec=not-a-valid-payload`);
  await expect(problem(page, "LINK_DECODE")).toBeVisible();
  await delivered(sent, "playground_problem");
  await delivered(sent, "playground_rendered", 2);

  expect(named(sent, "playground_opened").map((item) => item.properties.source)).toEqual([
    "json",
    "draft",
  ]);
  // The broken link falls back to the saved table draft, which renders on the new load.
  expect(named(sent, "playground_rendered").map((item) => item.properties.kind)).toEqual([
    "table",
    "table",
  ]);
  expect(named(sent, "playground_problem").map((item) => item.properties.code)).toEqual([
    "LINK_DECODE",
  ]);
  expect(JSON.stringify(sent)).not.toContain("Oslo");
});

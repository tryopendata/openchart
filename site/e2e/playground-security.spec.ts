/**
 * Security browser tests for the spec playground at /playground/: a link can carry
 * any spec, so markup in text fields must stay text, injected colors and unsafe
 * link or image schemes must be refused before anything mounts, and the page's
 * Content-Security-Policy (the /playground/* block of dist/_headers, applied here
 * by routing the document) must let the page render with no violation. Specs
 * arrive as #json= links built in src/pages/fixtures/playground/_links.ts.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import { jsonLink, lineSpecText } from "../src/pages/fixtures/playground/_links";
import { test } from "./test";

const PAYLOAD = "<img src=x onerror=window.__pwned=1>";
const stage = (page: Page) => page.locator("[data-playground-stage]");
const problem = (page: Page, code: string) =>
  page.locator(`[data-playground-problems] [data-problem-code="${code}"]`);
const anythingMounted = (page: Page) => stage(page).locator("svg, canvas, table, .oc-root");

/** Asserts the payload never ran as markup: no handler fired and no image was created from it. */
async function expectInert(page: Page) {
  expect(await page.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned)).toBe(
    undefined,
  );
  await expect(stage(page).locator('img[src="x"]')).toHaveCount(0);
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
}

/** Opens the spec as a #json= link and waits until `ready` shows it rendered. */
async function openRendered(page: Page, spec: object, ready: (page: Page) => Locator) {
  await page.goto(jsonLink(JSON.stringify(spec)));
  await expect(ready(page)).toBeVisible();
}

const rows = [
  { x: 1, y: 2, note: PAYLOAD },
  { x: 3, y: 5, note: "plain" },
];

test("markup in the chrome title renders as text", async ({ page }) => {
  await page.goto(jsonLink(lineSpecText(PAYLOAD)));
  await expect(stage(page)).toContainText("onerror=window.__pwned=1");
  await expectInert(page);
});

test("markup in a tooltip field renders as text when a mark is hovered", async ({ page }) => {
  await openRendered(
    page,
    {
      mark: "point",
      data: rows,
      encoding: {
        x: { field: "x", type: "quantitative" },
        y: { field: "y", type: "quantitative" },
        tooltip: [{ field: "note", type: "nominal" }],
      },
    },
    (p) => stage(p).locator("circle.oc-mark-point").first(),
  );
  await stage(page).locator("circle.oc-mark-point").first().hover();
  await expect(page.locator(".oc-tooltip")).toContainText("onerror=window.__pwned=1");
  await expectInert(page);
});

test("markup in a table cell renders as text", async ({ page }) => {
  await page.goto(
    jsonLink(
      JSON.stringify({
        type: "table",
        data: [{ name: PAYLOAD }],
        columns: [{ key: "name", label: "Name" }],
      }),
    ),
  );
  await expect(stage(page)).toContainText("onerror=window.__pwned=1");
  await expectInert(page);
});

test("markup in a graph node label stays inert", async ({ page }) => {
  await openRendered(
    page,
    {
      type: "graph",
      nodes: [
        { id: "a", label: PAYLOAD },
        { id: "b", label: "b" },
      ],
      edges: [{ source: "a", target: "b" }],
      encoding: { nodeLabel: { field: "label" } },
    },
    (p) => anythingMounted(p).first(),
  );
  await expectInert(page);
});

const colorSpec = (color: string) => ({
  mark: "point",
  data: rows,
  encoding: {
    x: { field: "x", type: "quantitative" },
    y: { field: "y", type: "quantitative" },
    color: { value: color },
  },
});

for (const color of ["red;position:fixed;inset:0", "url(https://example.com/x)"]) {
  test(`the color "${color}" is refused with INVALID_VALUE and nothing mounts`, async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.goto(jsonLink(JSON.stringify(colorSpec(color))));
    await expect(problem(page, "INVALID_VALUE").first()).toBeVisible();
    await expect(anythingMounted(page)).toHaveCount(0);
    expect(requests.filter((url) => url.startsWith("https://example.com"))).toEqual([]);
  });
}

test("a javascript: chrome link is refused and nothing mounts", async ({ page }) => {
  await page.goto(
    jsonLink(
      JSON.stringify({
        ...colorSpec("red"),
        chrome: { title: { text: "Click me", href: "javascript:window.__pwned=1" } },
      }),
    ),
  );
  await expect(problem(page, "INVALID_VALUE").first()).toBeVisible();
  await expect(anythingMounted(page)).toHaveCount(0);
  await expectInert(page);
});

test("a javascript: image cell is refused and nothing mounts", async ({ page }) => {
  await page.goto(
    jsonLink(
      JSON.stringify({
        type: "table",
        data: [{ logo: "javascript:window.__pwned=1", name: "Acme" }],
        columns: [
          { key: "logo", label: "", image: { width: 28, height: 28 } },
          { key: "name", label: "Name" },
        ],
      }),
    ),
  );
  await expect(problem(page, "INVALID_VALUE").first()).toBeVisible();
  await expect(anythingMounted(page)).toHaveCount(0);
  await expectInert(page);
});

/** The Content-Security-Policy of the `/playground/*` block in dist/_headers; fails with a message when there is none. */
function playgroundCspFromHeaders(): string {
  const file = resolve("dist/_headers");
  const lines = readFileSync(file, "utf8").split("\n");
  const start = lines.findIndex((line) => line.trim() === "/playground/*");
  if (start === -1) {
    throw new Error(
      `${file} has no "/playground/*" block, so the playground has no Content-Security-Policy to test. The playground-csp integration writes it at the end of the build.`,
    );
  }
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== "" && !/^\s/.test(line)) break;
    const match = line.match(/^\s+Content-Security-Policy:\s*(.+)$/i);
    if (match?.[1]) return match[1].trim();
  }
  throw new Error(
    `The "/playground/*" block in ${file} has no Content-Security-Policy header line.`,
  );
}

test("with the /playground/* CSP applied to the page, it renders and records no violation", async ({
  page,
}) => {
  const csp = playgroundCspFromHeaders();
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __violations: string[] }).__violations = seen;
    document.addEventListener("securitypolicyviolation", (event) => {
      seen.push(`${event.violatedDirective} blocked ${event.blockedURI}`);
    });
  });
  await page.route(
    (url) => url.pathname === "/playground/",
    async (route) => {
      if (route.request().resourceType() !== "document") return route.continue();
      const response = await route.fetch();
      return route.fulfill({
        response,
        headers: { ...response.headers(), "content-security-policy": csp },
      });
    },
  );
  await page.goto(jsonLink(lineSpecText("Rendered under the policy")));
  await expect(stage(page)).toContainText("Rendered under the policy");
  await expect(stage(page).locator("svg").first()).toBeVisible();
  expect(
    await page.evaluate(() => (window as unknown as { __violations: string[] }).__violations),
  ).toEqual([]);
});

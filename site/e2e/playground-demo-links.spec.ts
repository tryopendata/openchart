/**
 * "Open in playground" on a demo figure: the link opens the demo's spec file in
 * the playground, which draws the same chart with the site theme the figure
 * used. Marks are counted in the live chart on both pages, so a file that lost
 * rows or a link to the wrong demo shows as a different count.
 */
import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./test";

const CATALOG_PAGE = "/docs/comparison/bar/";

const marks = (scope: Locator) => scope.locator("svg .oc-mark-rect");

/** The page's first demo figure, scrolled into view and drawn live. */
async function firstLiveDemo(page: Page) {
  const demo = page.locator(".demo[data-demo]").first();
  const stage = demo.locator("[data-demo-stage]");
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toHaveAttribute("data-demo-live", "");
  return demo;
}

async function openExample(page: Page, link: Locator) {
  const popup = page.waitForEvent("popup");
  await link.click();
  const playground = await popup;
  await playground.waitForLoadState("domcontentloaded");
  expect(await playground.evaluate(() => window.opener === null)).toBe(true);
  return playground;
}

test("a standalone example opens its chart without leaving Getting started", async ({ page }) => {
  const path = "/docs/get-started/getting-started/";
  await page.goto(path);
  const frame = page.locator(".code-frame").filter({ hasText: "Language popularity" });
  const link = frame.getByRole("link", { name: "Open in playground" });
  await expect(link).toHaveAttribute("target", "_blank");
  const playground = await openExample(page, link);
  await expect(playground.locator("[data-playground-stage]")).toContainText("Language popularity");
  await expect(playground.locator("[data-playground-stage]")).toContainText("Python");
  await expect(page).toHaveURL(path);
  await expect(frame.locator("code")).toContainText("const spec");
  await playground.close();
});

test("a titled MDX example keeps the playground action within its label", async ({ page }) => {
  await page.goto("/docs/behavior/motion/");
  const frame = page.locator(".code-frame").filter({ hasText: "fluid.json" });
  const link = frame.getByRole("link", { name: "Open in playground" });
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(frame.getByRole("button", { name: "Copy" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const bounds = await link.evaluate((anchor) => {
    const label = document.createRange();
    label.selectNodeContents(anchor);
    const action = anchor.getBoundingClientRect();
    return { width: action.width, text: label.getBoundingClientRect().width };
  });
  expect(bounds.width).toBeCloseTo(bounds.text, 0);
  const playground = await openExample(page, link);
  await expect(playground.locator("[data-playground-stage]")).toContainText("India");
  await playground.close();
});

test("Open in playground on a catalog demo opens the same chart with the site theme", async ({
  page,
}) => {
  // Under reduced motion the figure draws at once, with every mark in place.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(CATALOG_PAGE);
  const demo = await firstLiveDemo(page);
  const id = await demo.getAttribute("data-demo");
  // The live chart only: the stage also keeps the light and dark static SVGs.
  const markCount = await marks(demo.locator("[data-demo-stage] .demo-live")).count();
  expect(markCount).toBeGreaterThan(0);

  const link = demo.locator("a[data-playground-link]");
  await expect(link).toHaveText("Open in playground");
  await expect(link).toHaveAttribute(
    "href",
    `/playground/?src=/playground/specs/${id}.json&theme=site`,
  );
  await expect(link).toHaveAttribute("target", "_blank");
  const playground = await openExample(page, link);
  await expect(page).toHaveURL(CATALOG_PAGE);
  await expect(playground).toHaveURL(/\/playground\//);
  const stage = playground.locator("[data-playground-stage]");
  await expect(marks(stage)).toHaveCount(markCount);
  const host = new URL(page.url()).host;
  await expect(playground.locator("[data-playground-source]")).toHaveText(`Loaded from ${host}`);
  const theme = playground.locator('button[data-action="theme"]');
  await expect(theme).toHaveAttribute("aria-pressed", "true");
  await expect(theme).toContainText("Site");
  await playground.close();
});

test("every figure's spec file is served as JSON", async ({ page, request }) => {
  await page.goto(CATALOG_PAGE);
  const hrefs = await page
    .locator("a[data-playground-link]")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  expect(hrefs.length).toBeGreaterThan(1);
  for (const href of hrefs) {
    const src = new URL(href, page.url()).searchParams.get("src") ?? "";
    const response = await request.get(src);
    expect(response.status(), src).toBe(200);
    expect(response.headers()["content-type"], src).toContain("json");
    expect(await response.json(), src).toHaveProperty("data");
  }
});

test("a failed copy keeps both actions together and the live status visually hidden", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
    document.execCommand = () => false;
  });
  await page.goto("/docs/correlation/bubble-playback/");
  const frame = page.locator(".code-frame").filter({ hasText: "gapminder.json" });
  const button = frame.getByRole("button");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [400, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await button.click();
    await expect(button).toHaveText("Copy failed");
    await expect(frame.getByRole("status")).toContainText("Copy failed");
    const link = await frame.getByRole("link").boundingBox();
    const copy = await button.boundingBox();
    const status = await frame.getByRole("status").boundingBox();
    if (!link || !copy || !status) throw new Error("Missing example actions or status");
    expect.soft(copy.y).toBeCloseTo(link.y, 0);
    expect.soft(copy.x).toBeGreaterThan(link.x + link.width);
    expect.soft(status.width).toBeLessThanOrEqual(1);
  }
});

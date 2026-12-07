/**
 * The hero's first screen at phone, tablet and desktop sizes: the chart has to be
 * in it, and at 1440 the first line of the spec excerpt too.
 * Each test sets its own viewport, so the file runs on the desktop project only.
 */
import { expect } from "@playwright/test";
import { test } from "./test";

const NARROW = [
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
];
const CHART_IN_VIEW_PX = 200;

test.beforeEach(({ page: _page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "sets its own viewports");
});

for (const viewport of NARROW) {
  test(`at ${viewport.width}x${viewport.height} at least ${CHART_IN_VIEW_PX}px of the hero chart is in the first screen`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const chart = page.locator("#desk [data-hero-chart]");
    await expect(chart).toBeVisible();
    await expect(page.locator("#desk astro-island[ssr]")).toHaveCount(0);
    const top = await chart.evaluate((element) => element.getBoundingClientRect().top);
    expect(viewport.height - top).toBeGreaterThanOrEqual(CHART_IN_VIEW_PX);
    await expect(page.locator("#desk .hero-lede:visible")).toHaveCount(1);
    await expect(page.locator("#desk .hero-lede:visible")).toContainText(
      "annotations and responsive layout",
    );
    await expect(page.locator("#desk #hero-install")).toBeVisible();
  });
}

test("at 1440x900 the hero keeps the full lede and its heading order", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.locator("#desk .hero-lede:visible")).toHaveCount(1);
  await expect(page.locator("#desk .hero-lede:visible")).toContainText("with animation");
  const firstHeading = page.getByRole("heading").first();
  await expect(firstHeading).toHaveJSProperty("tagName", "H1");
});

test("at 1440x900 the chart and the excerpt's first line fit in the first screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.locator("#desk astro-island[ssr]")).toHaveCount(0);
  for (const element of [
    page.locator("#desk [data-hero-chart]"),
    page.locator("#desk .hero-spec-excerpt .hero-spec-line").first(),
  ]) {
    await expect(element).toBeVisible();
    const box = await element.boundingBox();
    if (!box) throw new Error("The hero chart or first excerpt line has no visible box.");
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(900);
  }
});

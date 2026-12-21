/**
 * The responsive section's resize frame: its still when the chart cannot go
 * live, and the handle reaching the compact layout by drag and by keyboard.
 */
import { expect, type Page } from "@playwright/test";
import { LIVE_UNAVAILABLE_TEXT, NO_SCRIPT_TEXT } from "../src/components/shared/StillNote";
import { hydrated } from "./landing.test-support";
import { test } from "./test";

const COMPACT_BELOW_PX = 400;

test.describe("resize frame", () => {
  const section = (page: Page) => page.locator("#responsive");
  const slider = (page: Page) => section(page).getByRole("slider", { name: "Chart width" });
  const valueNow = async (page: Page) => Number(await slider(page).getAttribute("aria-valuenow"));
  /** The library's live chart, not the build-time static SVG it replaces. */
  const liveChart = (page: Page) =>
    section(page).locator("[data-resize-frame] svg:not(.demo-static)").first();
  /**
   * Only the compact layout writes this: it keeps one callout on the line and
   * moves the other (the 2020 low) to a numbered note under the plot.
   */
  const compactNote = (page: Page) => liveChart(page).getByRole("listitem");
  /** The line that corrects the lede when the chart stays a still. */
  const stillNote = (page: Page) => section(page).locator("[data-still-note]");

  test("without the chart library the frame keeps its still and a line says so", async ({
    page,
  }) => {
    const libraryFailed = page.waitForEvent("console", (message) =>
      message.text().includes("chart library could not be loaded"),
    );
    await page.route(/\/_astro\/chunk-[^/]+\.js$/, (route) => route.abort());
    await page.goto("/");
    await hydrated(section(page));
    await libraryFailed;
    await expect(stillNote(page)).toBeVisible();
    await expect(stillNote(page)).toHaveText(LIVE_UNAVAILABLE_TEXT);
    await expect(section(page).locator("[data-resize-frame] svg.demo-static:visible")).toHaveCount(
      1,
    );
    await expect(liveChart(page)).toHaveCount(0);
  });

  test("once the chart is live the still line stays hidden", async ({ page }) => {
    await page.goto("/");
    await hydrated(section(page));
    await expect(liveChart(page)).toBeVisible();
    await expect(stillNote(page)).toBeHidden();
  });

  test("without JavaScript a line under the frame says it is a still", async ({
    browser,
  }, testInfo) => {
    const context = await browser.newContext({
      ...testInfo.project.use,
      javaScriptEnabled: false,
    });
    const page = await context.newPage();
    await page.goto("/");
    await expect(stillNote(page)).toBeVisible();
    await expect(stillNote(page)).toHaveText(NO_SCRIPT_TEXT);
    await context.close();
  });

  /** Start wide enough to cross the breakpoint even on a phone in landscape. */
  async function openWideFrame(page: Page) {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto("/");
    await hydrated(section(page));
    await expect(liveChart(page)).toBeVisible();
    const start = await valueNow(page);
    expect(start).toBeGreaterThanOrEqual(COMPACT_BELOW_PX);
    await expect(compactNote(page)).toHaveCount(0);
    return start;
  }

  async function expectCompact(page: Page) {
    await expect.poll(() => valueNow(page)).toBeLessThan(COMPACT_BELOW_PX);
    await expect(section(page).locator("[data-resize-breakpoint]")).toHaveText(/^\s*compact\s*$/i);
    await expect(compactNote(page)).toHaveAccessibleName("2. Low: 0.3% in spring 2020");
    await expect(compactNote(page).locator(".oc-footnote-body")).toHaveText(
      "Low: 0.3% in spring 2020",
    );
    await expect(compactNote(page).locator(".oc-footnote-number")).toHaveText("2");
    await expect(liveChart(page).locator(".oc-annotation-footnote-number")).toHaveText("2");
  }

  test("a phone in portrait starts with the 2020 low in a footnote", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await hydrated(section(page));
    await expectCompact(page);
  });

  test("dragging the handle below 400px switches the chart to its compact layout", async ({
    page,
  }) => {
    const start = await openWideFrame(page);
    const target = 360;
    await slider(page).hover();
    const box = await slider(page).boundingBox();
    if (!box) throw new Error("The resize handle has no box: it is not rendered visibly.");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await expect(slider(page)).toBeInViewport();
    await page.mouse.down();
    await page.mouse.move(x - (start - target), y, { steps: 12 });
    await page.mouse.up();
    await expect.poll(() => valueNow(page)).toBe(target);
    await expectCompact(page);
  });

  test("arrow keys move the handle 20px at a time and reach the compact layout", async ({
    page,
  }) => {
    const start = await openWideFrame(page);
    await slider(page).focus();
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => valueNow(page)).toBe(start - 20);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => valueNow(page)).toBe(start);
    for (let width = start; width >= COMPACT_BELOW_PX; width -= 20) {
      await page.keyboard.press("ArrowLeft");
    }
    await expectCompact(page);
  });
});

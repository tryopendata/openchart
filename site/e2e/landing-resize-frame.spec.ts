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
  const compactNote = (page: Page) => liveChart(page).locator("text.oc-footnotes");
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

  /** At a starting width of 400px or more the live chart shows both callouts inline. */
  async function expectNotCompactYet(page: Page, start: number) {
    await expect(liveChart(page)).toBeVisible();
    if (start >= COMPACT_BELOW_PX) await expect(compactNote(page)).toHaveCount(0);
  }

  async function expectCompact(page: Page) {
    await expect.poll(() => valueNow(page)).toBeLessThan(COMPACT_BELOW_PX);
    await expect(section(page).locator("[data-resize-breakpoint]")).toHaveText(/^\s*compact\s*$/i);
    await expect(compactNote(page)).toContainText("Low: 0.3% in spring 2020");
    await expect(liveChart(page).locator(".oc-annotation-footnote-number")).toHaveCount(1);
  }

  test("dragging the handle below 400px switches the chart to its compact layout", async ({
    page,
  }) => {
    await page.goto("/");
    await hydrated(section(page));
    const start = await valueNow(page);
    await expectNotCompactYet(page, start);
    const target = Math.min(360, start - 40);
    const box = await slider(page).boundingBox();
    if (!box) throw new Error("The resize handle has no box: it is not rendered visibly.");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - (start - target), y, { steps: 12 });
    await page.mouse.up();
    await expectCompact(page);
  });

  test("arrow keys move the handle 20px at a time and reach the compact layout", async ({
    page,
  }) => {
    await page.goto("/");
    await hydrated(section(page));
    const min = Number(await slider(page).getAttribute("aria-valuemin"));
    const start = await valueNow(page);
    await expectNotCompactYet(page, start);
    await slider(page).focus();
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => valueNow(page)).toBe(Math.max(min, start - 20));
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => valueNow(page)).toBe(start);
    for (let press = 0; press < 100 && (await valueNow(page)) >= COMPACT_BELOW_PX; press += 1) {
      await page.keyboard.press("ArrowLeft");
    }
    await expectCompact(page);
  });
});

/** The landing page's length budget: new sections must not make the page longer than it was. */
import { expect } from "@playwright/test";
import { test } from "./test";

/** Measured 18,809 px at 1440x900 on 2026-12-07, after the edit section's rebuild; the cap allows 121 px. */
const MAX_PAGE_HEIGHT_PX = 18_930;

/** Measured 21,826 px at 375x812 with touch on 2026-12-07; the cap allows 124 px. */
const MAX_PHONE_PAGE_HEIGHT_PX = 21_950;

test("at 1440x900 the landing page is no taller than its budget", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "sets its own viewport");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeLessThanOrEqual(MAX_PAGE_HEIGHT_PX);
});

test("at 375x812 the landing page is no taller than its budget", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeLessThanOrEqual(MAX_PHONE_PAGE_HEIGHT_PX);
});

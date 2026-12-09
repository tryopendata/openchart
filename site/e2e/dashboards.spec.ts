/**
 * The live mock dashboards on the dashboards recipe in a real browser: each
 * mounts its charts as it scrolls in, new fixture readings replace the KPI
 * values, Pause holds them, and without JavaScript the static first state
 * shows with no Pause button.
 */
import { expect, type Page } from "@playwright/test";
import { test } from "./test";

const PAGE = "/docs/recipes/dashboards/";

const dashboard = (page: Page, id: string) => page.locator(`[data-dashboard="${id}"]`);
const value = (page: Page, id: string, tile: string) =>
  dashboard(page, id).locator(`[data-dashboard-tile="${tile}"] [data-dashboard-value]`);

/** The ops board's interval (ops-board.dashboard.ts). */
const OPS_INTERVAL_MS = 2_000;

test("new readings replace the KPI values, and Pause holds them @controls", async ({ page }) => {
  // The page's clock runs only when the test advances it, so "nothing changed
  // while paused" is checked over a known span instead of a guessed sleep.
  await page.clock.install();
  await page.goto(PAGE);
  const ops = dashboard(page, "ops-board");
  await ops.scrollIntoViewIfNeeded();
  const charts = ops.locator("[data-dashboard-chart]");
  await expect(async () => {
    await page.clock.runFor(100);
    await expect(ops.locator("[data-dashboard-live]")).toHaveCount(await charts.count(), {
      timeout: 100,
    });
  }).toPass();
  await expect(ops.locator("svg.demo-static:visible")).toHaveCount(0);

  const requests = value(page, "ops-board", "requests");
  const first = await requests.textContent();
  await page.clock.runFor(OPS_INTERVAL_MS);
  await expect(requests).not.toHaveText(first ?? "");

  const pause = ops.getByRole("button", { name: "Pause updates" });
  await pause.click();
  await expect(pause).toHaveAttribute("aria-pressed", "true");
  const held = await requests.textContent();
  await page.clock.runFor(OPS_INTERVAL_MS * 3);
  await expect(requests).toHaveText(held ?? "");

  await pause.click();
  await expect(pause).toHaveAttribute("aria-pressed", "false");
  await page.clock.runFor(OPS_INTERVAL_MS);
  await expect(requests).not.toHaveText(held ?? "");
});

test("without JavaScript the dashboards show their first state", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(PAGE);
  for (const id of ["saas-overview", "ops-board"]) {
    await expect(dashboard(page, id).locator("[data-dashboard-toggle]")).toBeHidden();
    await expect(dashboard(page, id).locator("svg.demo-static:visible").first()).toBeVisible();
    await expect(dashboard(page, id).locator("[data-dashboard-value]").first()).not.toBeEmpty();
  }
  await context.close();
});

/**
 * Scroll stories on the scrollytelling page in a real browser: the stage pins
 * to the top of the viewport while the paragraphs scroll beneath it, each
 * paragraph that crosses the trigger line moves the live chart to its step,
 * and scrolling back steps it back. Without JavaScript the paragraphs read as
 * a list under the static chart.
 */
import { expect, type Page } from "@playwright/test";
import { test } from "./test";

const PAGE = "/docs/behavior/scrollytelling/";
const STORY = "behavior/story-temperature";

const demo = (page: Page) => page.locator(`.demo[data-demo="${STORY}"]`);
const steps = (page: Page) => demo(page).locator("[data-demo-story-step]");
/** The live chart's accessible name, which names its title ("Bar chart showing <title> …"). */
const chartName = (page: Page) =>
  demo(page).locator('.demo-live svg.oc-chart .oc-graphic[role="img"]').getAttribute("aria-label");

/** Scrolls so the paragraph's top sits a little above the bottom of the viewport. */
async function scrollToStep(page: Page, index: number) {
  await steps(page)
    .nth(index)
    .evaluate((step) => {
      const top = step.getBoundingClientRect().top + window.scrollY;
      window.scrollTo(0, top - window.innerHeight * 0.6);
    });
}

test("each paragraph moves the pinned chart to its step, and back @controls", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(PAGE);
  await scrollToStep(page, 0);
  await expect(demo(page).locator("[data-demo-stage]")).toHaveAttribute("data-demo-live", "");
  await expect(steps(page).first()).toHaveAttribute("data-demo-story-current", "true");
  await expect.poll(() => chartName(page)).toMatch(/showing Every reading since/);

  await scrollToStep(page, 1);
  await expect(steps(page).nth(1)).toHaveAttribute("aria-current", "step");
  await expect.poll(() => chartName(page)).toMatch(/showing Global temperature rose/);
  const stageTop = await demo(page)
    .locator("[data-demo-stage]")
    .evaluate((stage) => stage.getBoundingClientRect().top);
  expect(stageTop, "the stage is pinned to the top of the viewport").toBe(0);

  await scrollToStep(page, 3);
  await expect.poll(() => chartName(page)).toMatch(/showing Of the \d+ readings/);

  await scrollToStep(page, 0);
  await expect(steps(page).first()).toHaveAttribute("data-demo-story-current", "true");
  await expect.poll(() => chartName(page)).toMatch(/showing Every reading since/);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the paragraphs read as a list under the static chart @controls", async ({ page }) => {
    await page.goto(PAGE);
    await expect(demo(page).locator("svg.demo-static:visible")).toHaveCount(1);
    await expect(steps(page)).toHaveCount(4);
    for (const step of await steps(page).all()) await expect(step).toBeVisible();
  });
});

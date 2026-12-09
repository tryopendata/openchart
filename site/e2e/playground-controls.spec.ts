/**
 * Browser tests for the playground's theme and width controls: the Site theme
 * toggle (`button[data-action="theme"]`) starts from `theme=site`, redraws the
 * spec with the other theme and keeps the address in step; the width select
 * (`[data-playground-width]`) holds the stage to Fit, 360, 600 or 720 pixels and
 * forgets the choice on reload. Waits are on state, never on the page's timers.
 */
import { expect, type Page } from "@playwright/test";
import { lineSpecText, PLAYGROUND, specLink } from "../src/pages/fixtures/playground/_links";
import { test } from "./test";

const editor = (page: Page) => page.locator("#playground-editor");
const stage = (page: Page) => page.locator("[data-playground-stage]");
const themeButton = (page: Page) => page.locator('button[data-action="theme"]');
const widthSelect = (page: Page) => page.locator("select[data-playground-width]");
const renderedChart = (page: Page) => stage(page).locator("svg").first();

/** How the chart's title is drawn (font, size and color), which the theme decides. */
const titleStyle = (page: Page) => stage(page).locator(".oc-title").getAttribute("style");

/** The rendered chart's width in CSS pixels. */
async function chartWidth(page: Page): Promise<number> {
  const box = await renderedChart(page).boundingBox();
  if (!box) throw new Error("The stage's chart has no layout box.");
  return box.width;
}

test("the theme control starts pressed from theme=site and switching redraws with the spec's own theme", async ({
  page,
}) => {
  const link = specLink(lineSpecText("Themed line"));
  await page.goto(link.replace(PLAYGROUND, `${PLAYGROUND}?theme=site`));
  await expect(themeButton(page)).toHaveAttribute("aria-pressed", "true");
  await expect(themeButton(page)).toHaveText("Site theme");
  await expect(renderedChart(page)).toBeVisible();
  const siteTitle = await titleStyle(page);

  await themeButton(page).click();
  await expect(themeButton(page)).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => titleStyle(page)).not.toBe(siteTitle);
  await expect(stage(page)).toContainText("Themed line");
  expect(new URL(page.url()).searchParams.has("theme")).toBe(false);

  await themeButton(page).click();
  await expect(themeButton(page)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => titleStyle(page)).toBe(siteTitle);
  expect(new URL(page.url()).searchParams.get("theme")).toBe("site");
});

test("without theme=site the control starts unpressed", async ({ page }) => {
  await page.goto(specLink(lineSpecText("Spec theme line")));
  await expect(renderedChart(page)).toBeVisible();
  await expect(themeButton(page)).toHaveAttribute("aria-pressed", "false");
});

test("the address rewrite after an edit keeps theme=site and drops src", async ({ page }) => {
  await page.goto(`${PLAYGROUND}?src=/fixtures/playground/line.json&theme=site`);
  await expect(stage(page)).toContainText("Fixture source line");
  await editor(page).fill(lineSpecText("Edited with the site theme"));
  await expect.poll(() => new URL(page.url()).hash).toMatch(/^#spec=[A-Za-z0-9_-]+$/);
  const rewritten = new URL(page.url());
  expect(rewritten.pathname).toBe(PLAYGROUND);
  expect(rewritten.searchParams.get("theme")).toBe("site");
  expect(rewritten.searchParams.has("src")).toBe(false);
});

test("the width control offers Fit, 360, 600 and 720, fits by default, and holds the render to the chosen width", async ({
  page,
}) => {
  // Wide enough that the fitted render is wider than the two smaller choices.
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(specLink(lineSpecText("Sized line")));
  await expect(renderedChart(page)).toBeVisible();
  await expect(widthSelect(page).locator("option")).toHaveText(["Fit", "360", "600", "720"]);
  await expect(widthSelect(page)).toHaveValue("fit");
  const fitted = await chartWidth(page);
  expect(fitted).toBeGreaterThan(600);

  for (const width of [360, 600, 720]) {
    await widthSelect(page).selectOption(String(width));
    await expect(stage(page)).toHaveCSS("max-width", `${width}px`);
    // The render takes the chosen width, or the whole column when that is narrower.
    const expected = Math.min(width, fitted);
    await expect.poll(() => chartWidth(page)).toBeLessThanOrEqual(width);
    await expect.poll(() => chartWidth(page)).toBeGreaterThan(expected - 2);
  }

  await widthSelect(page).selectOption("fit");
  await expect(stage(page)).toHaveCSS("max-width", "none");
  await expect.poll(() => chartWidth(page)).toBe(fitted);
});

test("the width choice is not kept across a reload", async ({ page }) => {
  await page.goto(specLink(lineSpecText("Reloaded line")));
  await expect(renderedChart(page)).toBeVisible();
  await widthSelect(page).selectOption("360");
  await expect(stage(page)).toHaveCSS("max-width", "360px");
  await page.reload();
  await expect(renderedChart(page)).toBeVisible();
  await expect(widthSelect(page)).toHaveValue("fit");
  await expect(stage(page)).toHaveCSS("max-width", "none");
});

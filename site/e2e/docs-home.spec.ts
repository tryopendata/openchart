/**
 * Browser tests for the docs home (/docs/), on the desktop and mobile projects:
 * axe in both themes once every chart has been seen, the spec panel's Copy, the
 * area row's jumps, and no sideways scroll on a phone, where the spec's long
 * lines wrap. They find things by role and name, and by the `data-docs-home-*`
 * hooks in src/pages/docs/index.astro.
 */
import { expect, type Page } from "@playwright/test";
import { docsHomeLead } from "../src/demos/docs-home/lead";
import { pageViolations } from "./axe";
import { sidewaysOverflow } from "./layout";
import { test } from "./test";

const HOME = "/docs/";

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

/** Resolves after the browser has painted twice, so scroll-driven work has run. */
async function settle(page: Page) {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

/** Scrolls from top to bottom a step at a time, so every chart is seen and mounted once. */
async function scrollThrough(page: Page) {
  for (let step = 0; step < 200; step += 1) {
    const { y, end, height } = await page.evaluate(() => ({
      y: window.scrollY,
      end: document.documentElement.scrollHeight - window.innerHeight,
      height: window.innerHeight,
    }));
    if (y >= end - 1) break;
    await page.evaluate((top) => window.scrollTo(0, top), y + height * 0.6);
    await settle(page);
  }
}

for (const scheme of ["light", "dark"] as const) {
  test(`the docs home in ${scheme} passes axe after a full scroll, with no console errors`, async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(HOME);
    await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${scheme}\\b`));
    await scrollThrough(page);
    expect(await pageViolations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("the lead chart goes live and the spec panel's Copy puts its full spec on the clipboard", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(HOME);
  const stage = page.locator(`.demo[data-demo="${docsHomeLead.id}"] [data-demo-stage]`);
  await expect(stage).toHaveAttribute("data-demo-live", "");
  // Not found by its name: the name changes to "Copied", which "Copy" no longer matches.
  const copy = page.locator("[data-docs-home-spec]").getByRole("button");
  await expect(copy).toHaveText("Copy");
  await copy.click();
  await expect(copy).toHaveText("Copied");
  const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(copied).toEqual(JSON.parse(JSON.stringify(docsHomeLead.spec)));
});

test("each area in the row under the lead figure jumps to that area's heading", async ({
  page,
}) => {
  await page.goto(HOME);
  const links = page.getByRole("navigation", { name: "Documentation areas" }).getByRole("link");
  await expect(links).toHaveCount(4);
  for (const link of await links.all()) {
    const target = (await link.getAttribute("href")) ?? "";
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${target}$`));
    await expect(page.locator(`h2${target}`)).toBeInViewport();
  }
});

for (const width of [360, 390]) {
  test(`at ${width}px the docs home does not scroll sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(HOME);
    await scrollThrough(page);
    const { scroll, past } = await sidewaysOverflow(page);
    expect(scroll).toBeLessThanOrEqual(0);
    expect(past).toBeLessThanOrEqual(0);
  });
}

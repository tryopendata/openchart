/**
 * Browser checks for the hero's spec excerpt and fuel controls.
 * Fuel selection scrolls the phone's chip row without moving the page.
 */
import { expect, type Page } from "@playwright/test";
import { HERO_SPOTLIGHTS } from "../src/landing/hero";
import { test } from "./test";

const PHONE = { width: 390, height: 844 };

const desk = (page: Page) => page.locator("#desk");
const spotlightGroup = (page: Page) => desk(page).getByRole("group", { name: "Spotlight a fuel" });

/** The chip's left and right edges against the row's visible box, in CSS pixels. */
async function chipInRow(page: Page, name: string) {
  return spotlightGroup(page).evaluate((row, label) => {
    const chip = [...row.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === label,
    );
    if (!chip) throw new Error(`No spotlight chip is named "${label}".`);
    const rowBox = row.getBoundingClientRect();
    const chipBox = chip.getBoundingClientRect();
    return {
      scrolls: row.scrollWidth > row.clientWidth,
      inView: chipBox.left >= rowBox.left - 1 && chipBox.right <= rowBox.right + 1,
    };
  }, name);
}

test("picking a fuel while the picker is above the viewport scrolls only the chip row", async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await page.goto("/");
  await expect(spotlightGroup(page)).toBeVisible();
  await expect(desk(page).locator("astro-island[ssr]")).toHaveCount(0);

  const last = HERO_SPOTLIGHTS.at(-1) ?? "";
  const lastChip = spotlightGroup(page).getByRole("button", { name: last, exact: true });
  const before = await chipInRow(page, last);
  expect(before.scrolls, "the fuels overflow their row at 390px").toBe(true);
  expect(before.inView, `${last} starts outside the row's visible box`).toBe(false);

  // Park the picker above the viewport, then press the chip from the keyboard: Playwright's
  // click would scroll it into view first.
  const pickerBottom = await spotlightGroup(page).evaluate(
    (row) => row.getBoundingClientRect().bottom + window.scrollY,
  );
  // Instant, and settled for two frames: the page's smooth scrolling would still be moving when scrollY is read.
  const scrollY = await page.evaluate(async (y) => {
    window.scrollTo({ top: y, behavior: "instant" });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return window.scrollY;
  }, pickerBottom + PHONE.height);
  // A trusted key press, unlike a dispatched click, counts as the reader taking over the demo,
  // so the player starting up afterwards can't reset the pick to Coal.
  await lastChip.evaluate((chip) => chip.focus({ preventScroll: true }));
  await page.keyboard.press("Enter");
  await expect(lastChip).toHaveAttribute("aria-pressed", "true");
  await expect(desk(page).getByRole("button", { name: "Replay demo", exact: true })).toBeVisible();

  await expect.poll(async () => (await chipInRow(page, last)).inView).toBe(true);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
});

const excerpt = (page: Page) => desk(page).locator("[data-spec-excerpt]");
const excerptRows = (page: Page) => excerpt(page).locator(".hero-spec-line");
const lineCoal = [
  "{",
  '"mark": { "type": "line", "strokeWidth": 2 },',
  "…",
  '"encoding": { …, "color": { …, "highlight": [ "Coal" ] } }',
  "}",
];
const lineGas = [
  "{",
  '"mark": { "type": "line", "strokeWidth": 2 },',
  "…",
  '"encoding": { …, "color": { …, "highlight": [ "Gas" ] } }',
  "}",
];
const areaGas = [
  "{",
  '"mark": "area",',
  "…",
  '"encoding": { …, "color": { …, "highlight": [ "Gas" ] } }',
  "}",
];

test("the desktop excerpt shows the active spec and marks only the last control change", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(excerpt(page)).toBeVisible();
  await expect(excerptRows(page)).toHaveText(lineCoal);
  const disclosure = desk(page).locator("details.hero-spec-details");
  await expect(disclosure).not.toHaveAttribute("open");

  await spotlightGroup(page).getByRole("button", { name: "Gas", exact: true }).click();
  await expect(excerptRows(page)).toHaveText(lineGas);
  await expect(excerpt(page).locator("[data-spec-added]")).toHaveText([lineGas[3] ?? ""]);
  await expect(desk(page).locator("[data-hero-chart]")).toContainText("Natural gas climbed");

  await desk(page).getByRole("tab", { name: "Stacked area", exact: true }).click();
  await expect(excerptRows(page)).toHaveText(areaGas);
  await expect(excerpt(page).locator("[data-spec-added]")).toHaveText(['"mark": "area",']);
  await expect(desk(page).locator("[data-hero-chart]")).toHaveAttribute("data-hero-kind", "area");
  await expect(disclosure).not.toHaveAttribute("open");
  await expect(excerpt(page).getByRole("button")).toHaveCount(0);
});

test("at 375 the excerpt stays hidden and the full spec stays closed", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await expect(spotlightGroup(page)).toBeVisible();
  await expect(desk(page).locator(".hero-spec-excerpt")).toBeHidden();
  await expect(desk(page).locator("details.hero-spec-details")).not.toHaveAttribute("open");
});

test("without JavaScript the default excerpt reads on desktop and is hidden on a phone", async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 1440, height: 900 },
  });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await expect(excerpt(page)).toBeVisible();
    await expect(excerptRows(page)).toHaveText(lineCoal);
    await expect(desk(page).locator("details.hero-spec-details")).not.toHaveAttribute("open");
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(desk(page).locator(".hero-spec-excerpt")).toBeHidden();
    await expect(desk(page).locator("details.hero-spec-details")).not.toHaveAttribute("open");
  } finally {
    await context.close();
  }
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    test(`at ${viewport.width} the hero figure keeps its box through hydration with ${reducedMotion}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion });
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(/\/HeroDesk\.[^/]+\.js$/, async (route) => {
        await held;
        await route.continue();
      });
      try {
        await page.goto("/", { waitUntil: "domcontentloaded" });
        await page.evaluate(() => document.fonts.ready);
        const island = desk(page).locator("astro-island[component-export='default']");
        await expect(island).toHaveAttribute("ssr", "");
        const figure = desk(page).locator(".hero-figure");
        const chart = desk(page).locator("[data-hero-chart]");
        const before = { figure: await figure.boundingBox(), chart: await chart.boundingBox() };
        expect(before.figure).not.toBeNull();
        release();
        await expect(spotlightGroup(page)).toBeVisible();
        await expect(island).not.toHaveAttribute("ssr");
        if (reducedMotion === "no-preference") {
          await expect(desk(page).locator("[data-demo-control]")).toBeVisible();
        } else {
          await expect(desk(page).locator("[data-demo-control]")).toHaveCount(0);
        }
        expect({ figure: await figure.boundingBox(), chart: await chart.boundingBox() }).toEqual(
          before,
        );
      } finally {
        release();
      }
    });
  }
}

test("reader input before the player chunk loads cancels self-play and keeps Replay live", async ({
  page,
}) => {
  await page.clock.install();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/HeroDemo\.[^/]+\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  try {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const coal = spotlightGroup(page).getByRole("button", { name: "Coal", exact: true });
    await coal.click();
    await expect(desk(page).locator("[data-demo-control]")).toHaveCount(0);
    release();
    const replay = desk(page).getByRole("button", { name: "Replay demo", exact: true });
    await expect(replay).toBeVisible();
    await page.clock.runFor(10_000);
    await expect(coal).toHaveAttribute("aria-pressed", "true");
    await replay.click();
    await page.clock.runFor(2_000);
    await expect(
      spotlightGroup(page).getByRole("button", { name: "Gas", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(replay).toBeVisible();
  } finally {
    release();
  }
});

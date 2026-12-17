/**
 * The edit section's layout: the transaction column beside the plot, the log on
 * a small phone, the still without JavaScript, and saved edits restored at
 * another width without moving the figure.
 */
import { expect, type Page } from "@playwright/test";
import { STORAGE_KEY } from "../src/components/landing/edit/edit-state";
import { NO_SCRIPT_TEXT } from "../src/components/shared/StillNote";
import {
  calloutLabel,
  centreOf,
  clickCentre,
  displayOffset,
  editor,
  figure,
  goLive,
  liveChart,
  logRows,
  mouseDrag,
  readout,
  renderedTitle,
  resetButton,
  section,
  stillNote,
  title,
  undoButton,
} from "./landing-edit.test-support";
import { test } from "./test";

test.beforeEach(async ({ page }) => {
  await page.clock.install();
});

test.describe("the transaction log beside the chart at 1440x900", () => {
  test.use({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  test.skip(({ isMobile }) => isMobile, "a desktop layout");

  const specBlock = (page: Page) => section(page).locator(".edit-log");

  test("the readout is on screen whenever the chart is", async ({ page }) => {
    await goLive(page);
    await liveChart(page).evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    const viewport = page.viewportSize() ?? { width: 0, height: 0 };
    for (const box of [await liveChart(page).boundingBox(), await readout(page).boundingBox()]) {
      expect(box).not.toBeNull();
      expect(box?.y).toBeGreaterThanOrEqual(0);
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport.height);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(viewport.width);
    }
    const chart = await liveChart(page).boundingBox();
    const line = await readout(page).boundingBox();
    expect(line?.x, "the readout sits right of the chart").toBeGreaterThan(
      (chart?.x ?? 0) + (chart?.width ?? 0),
    );
  });

  test("the transaction log keeps four rows while values change", async ({ page }) => {
    await goLive(page);
    await expect(specBlock(page)).toHaveText("Edits appear here");
    const before = await specBlock(page).boundingBox();
    // Far left and down: dx goes negative and dy reaches three digits.
    await mouseDrag(page, await centreOf(calloutLabel(page)), { x: -260, y: 110 });
    await expect(readout(page)).toHaveText(/"dx":-\d+(?:\.\d)?,"dy":\d{3}(?:\.\d)?\}/);
    const rows: string[] = [];
    for (let move = 0; move < 4; move++) {
      if (move > 0) {
        await clickCentre(page, calloutLabel(page));
        await page.keyboard.press("ArrowDown");
        await resetButton(page).focus();
      }
      const offset = await page.evaluate(
        (key) => JSON.parse(sessionStorage.getItem(key) ?? "null").offset,
        STORAGE_KEY,
      );
      rows.unshift(`set /annotations/0/offset ${displayOffset(offset)} +2 more`);
      await expect(logRows(page)).toHaveText(rows);
    }
    const after = await specBlock(page).boundingBox();
    expect(after?.width).toBe(before?.width);
    expect(after?.height).toBe(before?.height);
  });
});

/**
 * How far the spec column's label sits above the chart's top gridline, in px.
 * The column starts level with the plot, so this is the same for the static
 * chart and the live one at every width.
 */
const columnAbovePlot = (page: Page) =>
  section(page).evaluate((element) => {
    const shown = [...element.querySelectorAll("[data-edit-chart] svg")].find(
      (svg) => svg.getBoundingClientRect().width > 0,
    );
    if (!shown) throw new Error("No chart is showing in the edit section.");
    const gridTops = [...shown.querySelectorAll(".oc-gridline")].map(
      (line) => line.getBoundingClientRect().top,
    );
    const label = element.querySelector(".edit-column-head");
    if (!label || gridTops.length === 0)
      throw new Error("No transaction header or gridlines to compare.");
    return Math.min(...gridTops) - label.getBoundingClientRect().top;
  });

/** How close counts as level: the static drawing rounds its coordinates, the live chart does not. */
const ALIGNED_PX = 3;

test.describe("the column beside the plot", () => {
  test.use({ reducedMotion: "reduce" });
  test.skip(({ isMobile }) => isMobile, "a desktop layout");

  for (const width of [1024, 1280, 1440]) {
    test(`starts level with the plot at ${width}px, static and live`, async ({ browser }) => {
      const viewport = { width, height: 900 };
      const staticPage = await (
        await browser.newContext({ viewport, javaScriptEnabled: false })
      ).newPage();
      await staticPage.goto("/");
      const staticGap = await columnAbovePlot(staticPage);
      await staticPage.context().close();

      const livePage = await (await browser.newContext({ viewport })).newPage();
      await goLive(livePage);
      await expect
        .poll(async () => Math.abs((await columnAbovePlot(livePage)) - staticGap))
        .toBeLessThan(ALIGNED_PX);
      await livePage.context().close();
    });
  }

  test("follows the plot when the window narrows", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await goLive(page);
    const gap = await columnAbovePlot(page);
    // At 1100 the live headline wraps to two lines and the plot starts lower than at 1440.
    await page.setViewportSize({ width: 1100, height: 900 });
    await expect
      .poll(async () => Math.abs((await columnAbovePlot(page)) - gap))
      .toBeLessThan(ALIGNED_PX);
  });
});

test("without JavaScript a line under the chart says it is a still", async ({
  browser,
}, testInfo) => {
  const context = await browser.newContext({ ...testInfo.project.use, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(stillNote(page)).toBeVisible();
  await expect(stillNote(page)).toHaveText(NO_SCRIPT_TEXT);
  await context.close();
});

test("Reset and the how-to wait for the live chart without moving anything when they appear", async ({
  browser,
}, testInfo) => {
  const viewport = testInfo.project.use.viewport ?? { width: 1280, height: 800 };
  const readoutBox = (page: Page) => section(page).locator(".edit-readout").boundingBox();
  const howTo = (page: Page) => section(page).locator(".edit-how-to");

  const staticPage = await (
    await browser.newContext({ viewport, javaScriptEnabled: false })
  ).newPage();
  await staticPage.goto("/");
  await expect(section(staticPage).locator(".edit-reset")).toBeHidden();
  await expect(howTo(staticPage)).toBeHidden();
  const before = await readoutBox(staticPage);
  await staticPage.context().close();

  const livePage = await (
    await browser.newContext({ viewport, reducedMotion: "reduce" })
  ).newPage();
  await goLive(livePage);
  await expect(resetButton(livePage)).toBeVisible();
  await expect(howTo(livePage)).toBeVisible();
  const after = await readoutBox(livePage);
  expect(after?.height).toBe(before?.height);
  await livePage.context().close();
});

test.describe("the transaction log on a small phone", () => {
  test.use({ reducedMotion: "reduce" });
  test.skip(({ isMobile }) => isMobile, "sets its own small viewport");

  for (const width of [320, 360]) {
    test(`fits ${width}px, before and after a move to a negative three-digit offset`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await goLive(page);
      const fits = () =>
        section(page).evaluate((element) =>
          [".edit-log"].every((selector) => {
            const box = element.querySelector(selector);
            return box !== null && box.getBoundingClientRect().right <= innerWidth;
          }),
        );
      expect(await fits()).toBe(true);
      await mouseDrag(page, await centreOf(calloutLabel(page)), { x: -240, y: 110 });
      await expect(readout(page)).toHaveText(/"dx":-\d{3}(?:\.\d)?,"dy":\d{3}(?:\.\d)?\}/);
      expect(await fits()).toBe(true);
    });
  }
});

/** The saved state must fit the same server frame before and after the island loads. */
test("saved fields apply after hydration without moving the figure or readout", async ({
  browser,
}) => {
  for (const width of [375, 768, 1024, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    await context.addInitScript(
      ({ key, title }) =>
        sessionStorage.setItem(key, JSON.stringify({ offset: { dx: 90, dy: 30 }, title })),
      { key: STORAGE_KEY, title: "US inflation is most of the way back down." },
    );
    const page = await context.newPage();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/EditDesk\.[\w-]+\.js$/, async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const boxes = () =>
      section(page).evaluate((element) =>
        [element, element.querySelector("figure"), element.querySelector(".edit-readout")].map(
          (node) => {
            const box = node?.getBoundingClientRect();
            return { height: box?.height, width: box?.width };
          },
        ),
      );
    const before = await boxes();
    const startingLines = await section(page)
      .locator("svg.demo-static:visible .oc-title tspan")
      .count();
    release();
    await figure(page).evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await expect.poll(() => renderedTitle(page)).toBe("US inflation is most of the way back down.");
    expect(await boxes()).toEqual(before);
    expect(Math.max(1, await title(page).locator("tspan").count())).toBeLessThanOrEqual(
      Math.max(1, startingLines),
    );
    if (width === 375)
      expect((await section(page).boundingBox())?.height).toBeLessThanOrEqual(1013.94);
    await context.close();
  }
});

test("the column keeps its order and reserves the status line", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await goLive(page);
  const column = section(page).locator(".edit-readout");
  const order = await column.evaluate((element) =>
    [...element.children].map((child) => child.className),
  );
  expect(order).toEqual([
    "edit-column-head",
    "edit-log",
    "edit-status",
    "edit-handler",
    "edit-saved",
    "edit-how-to",
  ]);
  const head = section(page).locator(".edit-column-head");
  await expect(head).toHaveText("TransactionsUndoReset");
  const header = await head.boundingBox();
  const label = await head.locator(".edit-spec-label").boundingBox();
  const undo = await undoButton(page).boundingBox();
  const reset = await resetButton(page).boundingBox();
  expect(label?.x).toBe(header?.x);
  expect(undo?.x).toBeGreaterThan((label?.x ?? 0) + (label?.width ?? 0));
  expect(reset?.y).toBe(undo?.y);
  expect((reset?.x ?? 0) + (reset?.width ?? 0)).toBeCloseTo(
    (header?.x ?? 0) + (header?.width ?? 0),
    0,
  );
  const log = section(page).locator(".edit-log");
  const status = section(page).locator(".edit-status");
  const before = await status.boundingBox();
  expect(before?.height).toBe(16);
  const style = await log.evaluate((element) => ({
    height: element.clientHeight,
    line: Number.parseFloat(getComputedStyle(element).lineHeight),
    surface: getComputedStyle(element).backgroundColor,
  }));
  expect(style.height).toBe(style.line * 4);
  expect(style.surface).not.toBe("rgba(0, 0, 0, 0)");
  await expect(section(page).locator("[data-edit-readout]")).toHaveCount(0);
  const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  for (const button of [undoButton(page), resetButton(page)])
    expect((await button.boundingBox())?.height).toBe(coarse ? 44 : 32);
  await mouseDrag(page, await centreOf(calloutLabel(page)), { x: -40, y: 50 });
  await expect(status).toHaveText("Moved the callout.");
  if (coarse) {
    await page.setViewportSize({ width: 375, height: 900 });
    expect((await section(page).boundingBox())?.height).toBeLessThanOrEqual(1013.94);
  }
  expect((await status.boundingBox())?.height).toBe(before?.height);
  const logBox = await log.boundingBox();
  for (const row of await logRows(page).all()) {
    const box = await row.boundingBox();
    expect(box?.x).toBe(logBox?.x);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
      (logBox?.x ?? 0) + (logBox?.width ?? 0),
    );
  }
  await expect(section(page).locator(".edit-how-to")).toHaveText(
    "Drag the callout, or tab to it and use the arrow keys. Double-click the title, or tab to it and press Enter, to rewrite it.",
  );
});

test("restoring at another width keeps the saved value and applies only a title that fits", async ({
  browser,
}) => {
  const wideTitle = "WWWW WWWW WWWW WWWW WWWW WWWW WWWW";
  for (const width of [375, 768, 1024, 1440]) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await goLive(page);
    await mouseDrag(page, await centreOf(calloutLabel(page)), { x: -40, y: 50 });
    await title(page).dblclick();
    await editor(page).fill(wideTitle);
    await editor(page).press("Enter");
    await expect.poll(() => renderedTitle(page)).toBe(wideTitle);
    const saved = await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY);
    await page.setViewportSize({ width, height: 900 });
    await page.reload();
    await figure(page).evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await expect
      .poll(() => renderedTitle(page))
      .toBe(width === 1440 ? wideTitle : "US inflation is most of the way back down");
    await expect(section(page).locator(".edit-status")).toHaveText(
      width === 1440 ? "Restored this tab's saved edits." : "Saved title does not fit this width.",
    );
    expect(await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).toBe(saved);
    await expect(logRows(page)).toHaveText(["Edits appear here"]);
    await expect(undoButton(page)).toBeDisabled();
    await context.close();
  }
});

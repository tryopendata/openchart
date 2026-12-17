/**
 * The edit section's self-demonstration: it drags the callout once when first
 * seen, commits through the handler, and stops for good at the reader's first
 * press, a saved edit or reduced motion.
 */
import { expect } from "@playwright/test";
import { startOffset } from "../src/components/landing/edit/edit-spec";
import { STORAGE_KEY } from "../src/components/landing/edit/edit-state";
import {
  calloutGeometry,
  calloutLabel,
  centreOf,
  clickCentre,
  DEMO_FAR_POINT,
  DEMO_WINDOW_MS,
  displayOffset,
  expectNudge,
  figure,
  goLive,
  liveChart,
  logRows,
  mouseDrag,
  moveStarted,
  offsetIn,
  offsetLine,
  PRESS,
  readout,
  readoutValues,
  recordReadout,
  resetButton,
  runsIn,
  START_LINE,
  section,
  undoButton,
} from "./landing-edit.test-support";
import { test } from "./test";

test.beforeEach(async ({ page }) => {
  await page.clock.install();
});

test.describe("the self-demonstration", () => {
  test.use({ reducedMotion: "no-preference" });

  test("runs once when first seen, commits through the handler and can be undone", async ({
    page,
  }) => {
    await goLive(page);
    await recordReadout(page);
    await figure(page).evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await moveStarted(page);
    await expect(section(page).locator(".demo-pointer")).toBeVisible();
    await expect.poll(async () => runsIn(await readoutValues(page))).toBe(1);
    await expect(readout(page)).toHaveText(offsetLine(DEMO_FAR_POINT));
    // Scroll away and back: it does not run again.
    await page.evaluate(() => window.scrollTo(0, 0));
    await figure(page).evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await page.clock.runFor(DEMO_WINDOW_MS);
    const values = await readoutValues(page);
    expect(runsIn(values)).toBe(1);
    expect(values.at(-1)).toBe(offsetLine(DEMO_FAR_POINT));
    await expect(logRows(page)).toHaveText([
      `set /annotations/0/offset ${displayOffset(DEMO_FAR_POINT)} +2 more`,
    ]);
    await expect(section(page).locator("[data-edit-ran]")).not.toHaveCount(0);
    await undoButton(page).click();
    await expect(readout(page)).toHaveText(`Undo: ${offsetLine(startOffset)}`);
    await expect(logRows(page).first()).toHaveText(
      `Undo: set /annotations/0/offset ${displayOffset(startOffset)} +2 more`,
    );
    await expect(resetButton(page)).toBeDisabled();
    await page.keyboard.press("ArrowDown");
    await expectNudge(page, startOffset.dy + 1);
    await resetButton(page).click();
    await page.clock.runFor(DEMO_WINDOW_MS);
    await expect(readout(page)).toHaveText(START_LINE);
    await expect(logRows(page)).toHaveText(["Edits appear here"]);
    await expect(undoButton(page)).toBeDisabled();
  });

  test("Pause holds the drag, Play continues it and Replay adds one transaction", async ({
    page,
  }) => {
    await goLive(page);
    await moveStarted(page);
    await section(page).getByRole("button", { name: "Pause demo", exact: true }).click();
    const held = await readout(page).textContent();
    const drawing = await calloutGeometry(page);
    expect(held).not.toBe(offsetLine(DEMO_FAR_POINT));
    await page.clock.runFor(DEMO_WINDOW_MS);
    await expect(readout(page)).toHaveText(held ?? "");
    expect(await calloutGeometry(page)).toEqual(drawing);
    await section(page).getByRole("button", { name: "Play demo", exact: true }).click();
    await expect(
      section(page).getByRole("button", { name: "Replay demo", exact: true }),
    ).toBeVisible();
    await expect(logRows(page)).toHaveText([offsetLine(DEMO_FAR_POINT)]);
    await section(page).getByRole("button", { name: "Replay demo", exact: true }).click();
    await expect(readout(page)).toHaveText(offsetLine(startOffset));
    await expect(
      section(page).getByRole("button", { name: "Replay demo", exact: true }),
    ).toBeVisible();
    await expect(logRows(page)).toHaveText([offsetLine(DEMO_FAR_POINT)]);
    await undoButton(page).click();
    await expect(readout(page)).toHaveText(`Undo: ${offsetLine(startOffset)}`);
  });

  test("a touch takes over a held drag and the relay finishes the reader's move", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: "no-preference",
    });
    const page = await context.newPage();
    await page.clock.install();
    await goLive(page);
    await moveStarted(page);
    await section(page).getByRole("button", { name: "Pause demo", exact: true }).click();
    const grabbed = offsetIn(await readout(page).textContent());
    const from = await centreOf(calloutLabel(page));
    const client = await context.newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
    await expect(
      section(page).getByRole("button", { name: "Replay demo", exact: true }),
    ).toBeVisible();
    for (let step = 1; step <= 8; step++) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: from.x - step * 4, y: from.y + step * 5 }],
      });
    }
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(readout(page)).not.toHaveText(offsetLine(grabbed));
    const dropped = offsetIn(await readout(page).textContent());
    const box = await calloutLabel(page).boundingBox();
    if (!box) throw new Error("The dragged callout has no box.");
    expect(Math.abs(box.x + box.width / 2 - (from.x - 32))).toBeLessThanOrEqual(3);
    expect(Math.abs(box.y + box.height / 2 - (from.y + 40))).toBeLessThanOrEqual(3);
    await expect(calloutLabel(page)).toHaveText("Peak of 8.5%in summer 2022");
    await page.clock.runFor(DEMO_WINDOW_MS);
    await expect(logRows(page)).toHaveText([offsetLine(dropped), offsetLine(grabbed)]);
    await context.close();
  });

  test("the Transactions header keeps its box when the player control loads", async ({ page }) => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const requested = page.waitForRequest(/\/EditDemo\.[\w-]+\.js$/);
    await page.route(/\/EditDemo\.[\w-]+\.js$/, async (route) => {
      await gate;
      await route.continue();
    });
    await goLive(page);
    await requested;
    const head = section(page).locator(".edit-column-head");
    const before = await head.boundingBox();
    const undo = await undoButton(page).boundingBox();
    const reset = await resetButton(page).boundingBox();
    const controls = await head.locator(".edit-controls").boundingBox();
    await expect(head).toHaveText("TransactionsUndoReset");
    release();
    await expect(head.getByRole("button", { name: "Pause demo", exact: true })).toBeVisible();
    expect(await head.boundingBox()).toEqual(before);
    expect(await undoButton(page).boundingBox()).toEqual(undo);
    expect(await resetButton(page).boundingBox()).toEqual(reset);
    expect(await head.locator(".edit-controls").boundingBox()).toEqual(controls);
  });

  test("saved edits keep the callout still with motion allowed", async ({ page }) => {
    const savedTitle = "US inflation is most of the way back down";
    const offset = { dx: 90, dy: 30 };
    await page.addInitScript(
      ({ key, offset, title }) => {
        sessionStorage.setItem(key, JSON.stringify({ offset, title }));
      },
      { key: STORAGE_KEY, offset, title: savedTitle },
    );
    await goLive(page);
    await expect(section(page).locator(".edit-status")).toHaveText(
      "Restored this tab's saved edits.",
    );
    await expect(
      section(page).getByRole("button", { name: "Replay demo", exact: true }),
    ).toBeVisible();
    await recordReadout(page);
    await page.clock.runFor(DEMO_WINDOW_MS);
    expect(await readoutValues(page)).toEqual([START_LINE]);
    const before = await calloutGeometry(page);
    await page.clock.runFor(DEMO_WINDOW_MS);
    expect(await calloutGeometry(page)).toEqual(before);
    await expect(logRows(page)).toHaveText([START_LINE]);
    expect(
      await page.evaluate((key) => JSON.parse(sessionStorage.getItem(key) ?? "null"), STORAGE_KEY),
    ).toEqual({ offset, title: savedTitle });
  });

  test("input before the player loads prevents self-play", async ({ page }) => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const requested = page.waitForRequest(/\/EditDemo\.[\w-]+\.js$/);
    await page.route(/\/EditDemo\.[\w-]+\.js$/, async (route) => {
      await gate;
      await route.continue();
    });
    await goLive(page);
    await requested;
    await clickCentre(page, calloutLabel(page));
    release();
    await expect(
      section(page).getByRole("button", { name: "Replay demo", exact: true }),
    ).toBeVisible();
    await recordReadout(page);
    await page.clock.runFor(DEMO_WINDOW_MS);
    expect(await readoutValues(page)).toEqual([START_LINE]);
    await expect(logRows(page)).toHaveText([START_LINE]);
  });

  for (const press of ["pointer", "pen", "key"] as const) {
    test(`stops for good at the first ${press} press inside the figure`, async ({ page }) => {
      await goLive(page);
      await recordReadout(page);
      await figure(page).evaluate((element) =>
        element.scrollIntoView({ block: "center", behavior: "instant" }),
      );
      await moveStarted(page);
      if (press === "pointer") {
        const at = await centreOf(readout(page));
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        await page.mouse.up();
      } else if (press === "pen") {
        const at = await centreOf(readout(page));
        const client = await page.context().newCDPSession(page);
        await client.send("Input.dispatchMouseEvent", {
          type: "mousePressed",
          ...at,
          button: "left",
          buttons: 1,
          clickCount: 1,
          pointerType: "pen",
        });
        await page.clock.runFor(DEMO_WINDOW_MS);
        await client.send("Input.dispatchMouseEvent", {
          type: "mouseReleased",
          ...at,
          button: "left",
          buttons: 0,
          clickCount: 1,
          pointerType: "pen",
        });
      } else {
        // Focus alone is not a press; the key that follows is.
        await figure(page).locator("figcaption a").focus();
        await page.keyboard.press("Shift");
      }
      // Nothing to wait on: this checks the rest of the run never plays.
      await page.clock.runFor(DEMO_WINDOW_MS);
      const values = await readoutValues(page);
      const beforePress = values.slice(0, values.indexOf(PRESS));
      expect(beforePress.at(-1), "the press came while the callout was moving").not.toBe(
        START_LINE,
      );
      // The callout stays where the press found it.
      expect(values.slice(values.indexOf(PRESS) + 1)).toEqual([]);
    });
  }

  test("a grab of the callout mid-run drags it on from where it is", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "a mouse drag");
    await goLive(page);
    await figure(page).evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    // The completed drop gives the mouse a stable label to grab.
    await page.waitForFunction(
      (far) => document.querySelector("#edit .edit-log li:first-child")?.textContent === far,
      offsetLine(DEMO_FAR_POINT),
      { polling: "raf" },
    );
    // Read in one step: each frame of the run redraws the chart, so a located element goes stale.
    const from = await section(page).evaluate((element) => {
      const label = element.querySelector(".oc-annotation-text .oc-annotation-label");
      if (!label) throw new Error("The callout's label is not in the chart.");
      const box = label.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    const grabbed = offsetIn(await readout(page).textContent());
    await page.mouse.move(from.x - 30, from.y + 40, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => offsetIn(await readout(page).textContent())).not.toEqual(grabbed);
    const dropped = offsetIn(await readout(page).textContent());
    expect(Math.abs(dropped.dx - (grabbed.dx - 30))).toBeLessThanOrEqual(3);
    expect(Math.abs(dropped.dy - (grabbed.dy + 40))).toBeLessThanOrEqual(3);
  });

  test("a touch that scrolls past the chart leaves the run playing", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "touch runs on the mobile project");
    await goLive(page);
    await recordReadout(page);
    await figure(page).evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await moveStarted(page);
    const chart = await liveChart(page).boundingBox();
    if (!chart) throw new Error("The live chart has no box.");
    // Low on the left of the plot, clear of the callout: a swipe up that scrolls the page.
    const from = { x: chart.x + chart.width * 0.3, y: chart.y + chart.height * 0.7 };
    const client = await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
    for (let step = 1; step <= 8; step++) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: from.x, y: from.y - step * 15 }],
      });
    }
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => runsIn(await readoutValues(page))).toBe(1);
    await expect(readout(page)).toHaveText(offsetLine(DEMO_FAR_POINT));
    expect(await readoutValues(page), "the run reached its far point").toContain(
      offsetLine(DEMO_FAR_POINT),
    );
  });

  test("turning on reduced motion mid-run puts the callout back and leaves it free", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "a mouse drag");
    await goLive(page);
    await figure(page).evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await moveStarted(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(readout(page)).toHaveText(START_LINE);
    // Over before any press: the line is announced again.
    await expect(section(page).locator(".edit-status")).toHaveAttribute("aria-live", "polite");
    // Motion back on does not replay the run.
    await recordReadout(page);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    // Nothing to wait on: this checks that no run starts within the demonstration's length.
    await page.clock.runFor(DEMO_WINDOW_MS);
    expect(await readoutValues(page)).toEqual([START_LINE]);
    await mouseDrag(page, await centreOf(calloutLabel(page)), { x: -40, y: 50 });
    await expect(readout(page)).not.toHaveText(START_LINE);
    await expect(resetButton(page)).toBeEnabled();
  });

  test("the status announces the committed gesture after self-play", async ({ page }) => {
    await goLive(page);
    await recordReadout(page);
    await figure(page).evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await moveStarted(page);
    await expect(section(page).locator(".edit-status")).toHaveAttribute("aria-busy", "true");
    await expect.poll(async () => runsIn(await readoutValues(page))).toBe(1);
    await expect(readout(page)).toHaveText(offsetLine(DEMO_FAR_POINT));
    await expect(section(page).locator(".edit-status")).toHaveText("Moved the callout.");
    await expect(section(page).locator(".edit-status")).toHaveAttribute("aria-live", "polite");
    await expect(section(page).locator(".edit-status")).toHaveAttribute("aria-busy", "false");
  });
});

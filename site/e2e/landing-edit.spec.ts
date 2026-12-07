/** Exercises the edit section through chart gestures and reloads. */
import { expect, type Locator, type Page } from "@playwright/test";
import { startOffset } from "../src/components/landing/edit/edit-spec";
import { STORAGE_KEY } from "../src/components/landing/edit/edit-state";
import { LIVE_UNAVAILABLE_TEXT, NO_SCRIPT_TEXT } from "../src/components/shared/StillNote";
import { landingCopy } from "../src/landing/copy";
import { test } from "./test";

test.beforeEach(async ({ page }) => {
  await page.clock.install();
});

const START_LINE = "Edits appear here";
const displayOffset = (offset: { dx: number; dy: number }) =>
  JSON.stringify({ dx: Number(offset.dx.toFixed(1)), dy: Number(offset.dy.toFixed(1)) });
const offsetLine = (offset: { dx: number; dy: number }) =>
  `set /annotations/0/offset ${displayOffset(offset)} +2 more`;
/** Longer than the self-demonstration (2.73s), so a second run would show inside it. */
const DEMO_WINDOW_MS = 4000;

const section = (page: Page) => page.locator("#edit");
const figure = (page: Page) => section(page).locator("figure");
const liveChart = (page: Page) => section(page).locator("[data-edit-chart] .oc-chart-root svg");
const callout = (page: Page) => liveChart(page).locator(".oc-annotation-text");
/** The callout's text, the part to grab: the group's box also spans its connector line. */
const calloutLabel = (page: Page) => callout(page).locator(".oc-annotation-label");
const readout = (page: Page) => section(page).locator(".edit-log li").first();
const resetButton = (page: Page) => section(page).getByRole("button", { name: "Reset" });
/** The line that corrects the lede when the chart stays a still. */
const stillNote = (page: Page) => section(page).locator("[data-still-note]");
/** The transaction rows, newest first. */
const logRows = (page: Page) => section(page).locator(".edit-log li");
const undoButton = (page: Page) => section(page).getByRole("button", { name: "Undo", exact: true });
const title = (page: Page) => liveChart(page).locator(".oc-title");
const renderedTitle = (page: Page) =>
  title(page).evaluate((element) => {
    const lines = [...element.querySelectorAll("tspan")];
    return lines.length
      ? lines.map((line) => line.textContent).join(" ")
      : (element.textContent ?? "");
  });
const editor = (page: Page) => section(page).locator("textarea");

const calloutGeometry = (page: Page) =>
  calloutLabel(page).evaluate((label) => ({
    x: label.getAttribute("x"),
    y: label.getAttribute("y"),
    text: label.textContent,
  }));
async function expectNudge(page: Page, dy: number) {
  await expect(readout(page)).toHaveText(/^set \/annotations\/0\/offset /);
  await expect.poll(async () => offsetIn(await readout(page).textContent()).dy).toBe(dy);
  const saved = await page.evaluate(
    (key) => JSON.parse(sessionStorage.getItem(key) ?? "null"),
    STORAGE_KEY,
  );
  expect(Number(saved.offset.dy.toFixed(1))).toBe(dy);
  await expect(readout(page)).toHaveText(offsetLine({ dx: saved.offset.dx, dy }));
}

/** Scrolls the figure to the middle of the screen and waits for the live chart. */
async function goLive(page: Page) {
  if (new URL(page.url()).hash === "#edit") await page.reload();
  else await page.goto("/#edit");
  await figure(page).evaluate((element) =>
    element.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  await expect(callout(page)).toBeVisible();
  // A font swap re-renders the chart; let it land before handling the callout.
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await figure(page).evaluate((element) =>
    element.scrollIntoView({ block: "center", behavior: "instant" }),
  );
}

/** The centre of an element on screen. */
async function centreOf(locator: Locator) {
  // A re-render (a font arriving, the stage settling) swaps the element out for a moment, so wait for a box.
  await expect.poll(() => locator.boundingBox(), "the element has a box on screen").not.toBeNull();
  const box = await locator.boundingBox();
  if (!box) throw new Error("The element lost its box on screen after it had one.");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Clicks an element without moving between press and release, which selects it in edit mode. */
async function clickCentre(page: Page, locator: Locator) {
  const { x, y } = await centreOf(locator);
  await page.mouse.click(x, y);
}

async function mouseDrag(page: Page, from: { x: number; y: number }, by: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 8 });
  await page.mouse.up();
}

/** The mark `recordReadout` puts in its list at the reader's first press. */
const PRESS = "press";

/**
 * Starts recording every value the readout shows, one sample per frame, so a
 * test can see a move that is over before it looks. The reader's first pointer
 * or key press is recorded too, as `PRESS`, in order with the values.
 */
async function recordReadout(page: Page) {
  await page.evaluate((press) => {
    const seen: string[] = [];
    (window as unknown as { readoutValues: string[] }).readoutValues = seen;
    let last = "";
    const record = () => {
      const text = document.querySelector("#edit .edit-log li:first-child")?.textContent ?? "";
      if (!text || text === last) return;
      last = text;
      seen.push(text);
    };
    const sample = () => {
      record();
      requestAnimationFrame(sample);
    };
    // The value showing at the press goes in before the mark, even if no frame has sampled it yet.
    const markPress = () => {
      if (seen.includes(press)) return;
      record();
      seen.push(press);
    };
    window.addEventListener("pointerdown", markPress, true);
    window.addEventListener("keydown", markPress, true);
    sample();
  }, PRESS);
}

/** Resolves on the first frame the readout leaves the starting offset, early in the run. */
const moveStarted = (page: Page) =>
  page.waitForFunction(
    ({ empty, start }) => {
      const text = document.querySelector("#edit .edit-log li:first-child")?.textContent;
      return text && text !== empty && text !== start;
    },
    { empty: START_LINE, start: offsetLine(startOffset) },
    { polling: "raf" },
  );

const readoutValues = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { readoutValues: string[] }).readoutValues]);

/** Counts runs that begin after the empty log. */
const runsIn = (values: string[]) =>
  values.filter((value, index) => value !== START_LINE && values[index - 1] === START_LINE).length;

test.describe("handling the chart", () => {
  test.use({ reducedMotion: "reduce" });

  test("#edit follows #motion with one h2", async ({ page }) => {
    await page.goto("/");
    const ids = await page
      .locator("[data-landing-section]")
      .evaluateAll((sections) => sections.map((element) => element.id));
    expect(ids.slice(ids.indexOf("edit") - 1, ids.indexOf("edit") + 1)).toEqual(["motion", "edit"]);
    const headings = section(page).locator("h2");
    await expect(headings).toHaveCount(1);
    await expect(headings).toHaveText(landingCopy.headings.edit);
  });

  test("the keyboard instructions move the callout and edit the title", async ({ page }) => {
    await goLive(page);
    await expect(section(page).locator(".edit-how-to")).toHaveText(
      "Drag the callout, or tab to it and use the arrow keys. Double-click the title, or tab to it and press Enter, to rewrite it.",
    );
    await page
      .locator("#motion")
      .getByRole("link", { name: "Bureau of Labor Statistics", exact: true })
      .focus();
    await page.keyboard.press("Tab");
    await expect(liveChart(page)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expectNudge(page, startOffset.dy + 1);
    await page.keyboard.press("Tab");
    await expect(liveChart(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(editor(page)).toBeVisible();
    await editor(page).fill("Prices");
    await editor(page).press("Enter");
    await expect.poll(() => renderedTitle(page)).toBe("Prices");
    await expect(logRows(page).first()).toHaveText('set /chrome/title {"text":"Prices"}');
  });

  test("the chart shows the callout and an empty transaction log", async ({ page }) => {
    await goLive(page);
    await expect(callout(page)).toContainText("Peak of 8.5%");
    await expect(figure(page).getByTestId("edit-callout")).toBeAttached();
    await expect(figure(page).getByRole("img", { name: "Peak of 8.5%", exact: true })).toHaveCount(
      0,
    );
    await expect(section(page).locator(".edit-saved")).toBeHidden();
    await expect(readout(page)).toHaveText(START_LINE);
  });

  test("dragging the callout with the mouse moves it and changes the readout", async ({ page }) => {
    await goLive(page);
    const before = await calloutLabel(page).boundingBox();
    await mouseDrag(page, await centreOf(calloutLabel(page)), { x: -40, y: 50 });
    await expect(readout(page)).not.toHaveText(START_LINE);
    const after = await calloutLabel(page).boundingBox();
    expect(after?.y).toBeGreaterThan((before?.y ?? 0) + 30);
  });

  test("selecting the callout and pressing an arrow key nudges it", async ({ page }) => {
    await goLive(page);
    const before = await calloutLabel(page).boundingBox();
    await clickCentre(page, calloutLabel(page));
    for (let press = 0; press < 3; press++) await page.keyboard.press("ArrowDown");
    await expectNudge(page, startOffset.dy + 3);
    const after = await calloutLabel(page).boundingBox();
    expect(after?.y).toBeCloseTo((before?.y ?? 0) + 3, 0);
  });

  test("Reset is off at the start, on after a move, and restores the offset", async ({ page }) => {
    await goLive(page);
    const original = await calloutGeometry(page);
    await expect(resetButton(page)).toBeDisabled();
    await mouseDrag(page, await centreOf(calloutLabel(page)), { x: -40, y: 50 });
    await expect(resetButton(page)).toBeEnabled();
    await resetButton(page).click();
    await expect(readout(page)).toHaveText(START_LINE);
    await expect.poll(() => calloutGeometry(page)).toEqual(original);
    await expect(resetButton(page)).toBeDisabled();
  });

  test("Delete on the selected callout does not remove it", async ({ page }) => {
    await goLive(page);
    await clickCentre(page, calloutLabel(page));
    await page.keyboard.press("Delete");
    await page.keyboard.press("Backspace");
    await expect(callout(page)).toHaveCount(1);
    await expect(callout(page)).toContainText("Peak of 8.5%");
    await expect(readout(page)).toHaveText(START_LINE);
  });

  test("Reset hands focus to the callout, selected, so the arrow keys carry on", async ({
    page,
  }) => {
    await goLive(page);
    await mouseDrag(page, await centreOf(calloutLabel(page)), { x: -40, y: 50 });
    await resetButton(page).click();
    await expect(readout(page)).toHaveText(START_LINE);
    await expect(liveChart(page)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expectNudge(page, startOffset.dy + 1);
  });

  test("a double-click on the plot opens no editor and adds no annotation", async ({ page }) => {
    await goLive(page);
    const chart = await liveChart(page).boundingBox();
    if (!chart) throw new Error("The live chart has no box.");
    // Low on the left of the plot: under the 2020 dip's level, clear of the line and the labels.
    await page.mouse.dblclick(chart.x + chart.width * 0.3, chart.y + chart.height * 0.55);
    await expect(editor(page)).toHaveCount(0);
    await expect(liveChart(page).locator("[data-annotation-index]")).toHaveCount(2);
  });

  test("title editing commits on Enter, cancels on Escape and refuses invalid titles", async ({
    page,
  }) => {
    await goLive(page);
    const original = await renderedTitle(page);
    const edited = `${original}.`;
    await title(page).dblclick();
    await expect(editor(page)).toBeVisible();
    await editor(page).fill(edited);
    await editor(page).press("Enter");
    await expect.poll(() => renderedTitle(page)).toBe(edited);
    await expect(logRows(page)).toHaveText([
      `set /chrome/title ${JSON.stringify({ text: edited })}`,
    ]);
    await title(page).dblclick();
    await editor(page).fill("Cancelled");
    await editor(page).press("Escape");
    await expect.poll(() => renderedTitle(page)).toBe(edited);
    await expect(logRows(page)).toHaveText([
      `set /chrome/title ${JSON.stringify({ text: edited })}`,
    ]);
    for (const [text, reason] of [
      ["", "empty title"],
      ["W".repeat(61), "title exceeds 60 characters"],
      [
        "WWWWW WWWWW WWWWW WWWWW WWWWW WWWWW WWWWW WWWWW WWWWW WWWWW",
        "title adds a line at this width",
      ],
    ]) {
      await title(page).dblclick();
      await editor(page).fill(text ?? "");
      await editor(page).press("Enter");
      await expect(logRows(page).first()).toHaveText(`Refused: ${reason}`);
      await expect.poll(() => renderedTitle(page)).toBe(edited);
    }
    await undoButton(page).click();
    await expect.poll(() => renderedTitle(page)).toBe(original);
    await expect(undoButton(page)).toBeDisabled();
  });

  test("a drag reports one transaction, marks the handler and Undo restores the exact position", async ({
    page,
  }) => {
    await goLive(page);
    await expect(undoButton(page)).toBeDisabled();
    const before = await calloutLabel(page).boundingBox();
    const from = await centreOf(calloutLabel(page));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 40, from.y + 50, { steps: 8 });
    const provisional = section(page).locator("[data-edit-preview]");
    await expect(provisional).toHaveText(/^set \/annotations\/0\/offset \{.*\} \+2 more$/);
    const liveRow = await provisional.textContent();
    expect(await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).toBeNull();
    await expect(undoButton(page)).toBeDisabled();
    await page.mouse.up();
    await expect(provisional).toHaveCount(0);
    await expect(logRows(page)).toHaveText([liveRow ?? ""]);
    await expect(logRows(page)).toHaveText([/^set \/annotations\/0\/offset \{.*\} \+2 more$/]);
    await expect(section(page).locator(".edit-saved")).toBeVisible();
    const saved = await page.evaluate(
      (key) => JSON.parse(sessionStorage.getItem(key) ?? "null"),
      STORAGE_KEY,
    );
    await expect(logRows(page)).toHaveText([
      `set /annotations/0/offset ${displayOffset(saved.offset)} +2 more`,
    ]);
    await expect(section(page).locator("[data-edit-ran]")).toHaveText([
      "  if (!accept(transaction)) return;\n",
      "  const result = applyEditTransaction(spec, transaction);\n",
      "  if (!result.ok) return;\n",
      "  spec = result.spec;\n",
      "  undoStack.push(result.inverse);\n",
      "  chart.update(spec);\n",
      "  save(spec);\n",
    ]);
    await undoButton(page).click();
    await expect(readout(page)).toHaveText(`Undo: ${offsetLine(startOffset)}`);
    expect(await calloutLabel(page).boundingBox()).toEqual(before);
    await expect(logRows(page)).toHaveText([
      `Undo: set /annotations/0/offset ${displayOffset(startOffset)} +2 more`,
      `set /annotations/0/offset ${displayOffset(saved.offset)} +2 more`,
    ]);
    await expect(undoButton(page)).toBeDisabled();
    await expect(resetButton(page)).toBeDisabled();
    await expect(section(page).locator(".edit-saved")).toBeHidden();
    expect(await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).toBeNull();
    await page.reload();
    await expect(readout(page)).toHaveText(START_LINE);
    await expect(section(page).locator(".edit-status")).not.toHaveText(
      "Restored this tab's saved edits.",
    );
  });

  test("reload keeps both edited fields and Reset clears the saved chart", async ({ page }) => {
    await goLive(page);
    await mouseDrag(page, await centreOf(calloutLabel(page)), { x: -40, y: 50 });

    await title(page).dblclick();
    await editor(page).fill("Prices are easing");
    await editor(page).press("Enter");
    const geometry = () =>
      calloutLabel(page).evaluate((label) => ({
        x: label.getAttribute("x"),
        y: label.getAttribute("y"),
        text: label.textContent,
      }));
    const moved = await geometry();
    await page.reload();
    await figure(page).evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await expect(title(page)).toHaveText("Prices are easing");
    await expect.poll(geometry).toEqual(moved);
    await expect(readout(page)).toHaveText(START_LINE);
    await expect(undoButton(page)).toBeDisabled();
    await resetButton(page).click();
    await page.reload();
    await figure(page).evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await expect(readout(page)).toHaveText(START_LINE);
    await expect.poll(() => renderedTitle(page)).toBe("US inflation is most of the way back down");
    await expect(logRows(page)).toHaveText(["Edits appear here"]);
    expect(await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).toBeNull();
  });

  test("malformed or unavailable session storage leaves a usable starting chart", async ({
    page,
  }) => {
    await goLive(page);
    const original = await calloutGeometry(page);
    await page.addInitScript(
      (key) => sessionStorage.setItem(key, '{"offset":{"dx":999,"dy":0},"title":"Prices"}'),
      STORAGE_KEY,
    );
    await goLive(page);
    await expect(readout(page)).toHaveText(START_LINE);
    await expect.poll(() => calloutGeometry(page)).toEqual(original);
    await expect.poll(() => renderedTitle(page)).toBe("US inflation is most of the way back down");
    await page.addInitScript(() =>
      Object.defineProperty(window, "sessionStorage", {
        get() {
          throw new Error("Storage blocked");
        },
      }),
    );
    await goLive(page);
    await expect(readout(page)).toHaveText(START_LINE);
    await expect.poll(() => calloutGeometry(page)).toEqual(original);
    await mouseDrag(page, await centreOf(calloutLabel(page)), { x: -40, y: 50 });
    await expect(logRows(page)).toHaveText([/set \/annotations\/0\/offset .* \+2 more/]);
    await expect(section(page).locator(".edit-saved")).toBeHidden();
    await expect(section(page).locator(".edit-status")).toContainText(
      "Session storage is unavailable",
    );
  });

  test("Enter on the selected callout opens no editor", async ({ page }) => {
    await goLive(page);
    await clickCentre(page, calloutLabel(page));
    await page.keyboard.press("Enter");
    await expect(editor(page)).toHaveCount(0);
    await expect(callout(page)).toContainText("Peak of 8.5%");
  });

  test("the callout and title show edit outlines under the pointer", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "hover needs a mouse");
    await goLive(page);
    const outlineOfHovered = () =>
      liveChart(page)
        .locator(".oc-editable-hover")
        .evaluate((element) => getComputedStyle(element).outlineStyle);
    await liveChart(page).locator(".oc-title").hover();
    expect(await outlineOfHovered()).not.toBe("none");
    await liveChart(page).locator(".oc-subtitle").hover();
    expect(await outlineOfHovered()).toBe("none");
    await calloutLabel(page).hover();
    expect(await outlineOfHovered()).not.toBe("none");
  });

  test("the keyboard reaches the callout and title, then leaves the chart", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "a keyboard journey");
    await goLive(page);
    const stage = section(page).locator("[data-edit-chart]");
    // Arriving on the chart from the keyboard selects the callout, inside the site's focus ring.
    await liveChart(page).focus();
    await expect(stage).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("ArrowDown");
    await expectNudge(page, startOffset.dy + 1);
    await page.keyboard.press("Tab");
    await expect(liveChart(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(editor(page)).toBeVisible();
    await editor(page).press("Escape");
    await page.keyboard.press("Tab");
    await expect(liveChart(page)).not.toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(liveChart(page)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expectNudge(page, startOffset.dy + 2);
  });

  test("without its edit rules the chart stays static", async ({ page }) => {
    const ruleLoadFailed = page.waitForEvent("console", (message) =>
      message.text().includes("edit rules could not be loaded"),
    );
    await page.route(/\/edit-tools\.[\w-]+\.js$/, (route) => route.abort());
    await page.goto("/");
    await figure(page).evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await ruleLoadFailed;
    // The chart library loads in parallel; give it the chance to (wrongly) mount.
    await page.waitForLoadState("networkidle");
    await expect(section(page).locator("[data-edit-chart] svg.demo-static:visible")).toHaveCount(1);
    await expect(liveChart(page)).toHaveCount(0);
    await expect(resetButton(page)).toBeHidden();
    await expect(stillNote(page)).toBeVisible();
    await expect(stillNote(page)).toHaveText(LIVE_UNAVAILABLE_TEXT);
  });

  test("without the chart library the chart stays static and says so", async ({ page }) => {
    const libraryFailed = page.waitForEvent("console", (message) =>
      message.text().includes("chart library could not be loaded"),
    );
    await page.route(/\/_astro\/chunk-[^/]+\.js$/, (route) => route.abort());
    await page.goto("/");
    await figure(page).evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await libraryFailed;
    await expect(stillNote(page)).toBeVisible();
    await expect(stillNote(page)).toHaveText(LIVE_UNAVAILABLE_TEXT);
    await expect(section(page).locator("[data-edit-chart] svg.demo-static:visible")).toHaveCount(1);
    await expect(liveChart(page)).toHaveCount(0);
  });

  test("once the chart is live the still line stays hidden", async ({ page }) => {
    await goLive(page);
    await expect(stillNote(page)).toBeHidden();
  });

  test("with reduced motion the callout never moves by itself", async ({ page }) => {
    await goLive(page);
    await recordReadout(page);
    // Nothing to wait on: this checks that no run starts within the demonstration's length.
    await page.clock.runFor(DEMO_WINDOW_MS);
    expect(await readoutValues(page)).toEqual([START_LINE]);
  });

  test("a touch drag moves the callout and a double tap edits the title", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "touch runs on the mobile project");
    await goLive(page);
    const from = await centreOf(calloutLabel(page));
    const client = await page.context().newCDPSession(page);
    const touch = (
      type: "touchStart" | "touchMove" | "touchEnd",
      points: { x: number; y: number }[],
    ) => client.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    await touch("touchStart", [from]);
    for (let step = 1; step <= 8; step++) {
      await touch("touchMove", [{ x: from.x - step * 5, y: from.y + step * 6 }]);
    }
    await touch("touchEnd", []);
    await expect(readout(page)).not.toHaveText(START_LINE);
    await expect(resetButton(page)).toBeEnabled();
    await title(page).tap();
    await title(page).tap();
    await expect(editor(page)).toBeVisible();
    await editor(page).fill("Prices");
    await editor(page).press("Enter");
    await expect(title(page)).toHaveText("Prices");
  });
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

/** The offset committed when the player drops the callout. */
const DEMO_FAR_POINT = { dx: 150, dy: 84 };

/** The offset a readout line shows. */
function offsetIn(line: string | null): { dx: number; dy: number } {
  const match = /"dx":(-?\d+(?:\.\d)?),"dy":(-?\d+(?:\.\d)?)/.exec(line ?? "");
  if (!match) throw new Error(`The readout shows no offset: ${line}`);
  return { dx: Number(match[1]), dy: Number(match[2]) };
}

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

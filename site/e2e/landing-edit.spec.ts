/** Exercises the edit section through chart gestures and reloads. */
import { expect } from "@playwright/test";
import { startOffset } from "../src/components/landing/edit/edit-spec";
import { STORAGE_KEY } from "../src/components/landing/edit/edit-state";
import { LIVE_UNAVAILABLE_TEXT } from "../src/components/shared/StillNote";
import { landingCopy } from "../src/landing/copy";
import {
  callout,
  calloutGeometry,
  calloutLabel,
  centreOf,
  clickCentre,
  DEMO_WINDOW_MS,
  displayOffset,
  editor,
  expectNudge,
  figure,
  goLive,
  liveChart,
  logRows,
  mouseDrag,
  offsetLine,
  readout,
  readoutValues,
  recordReadout,
  renderedTitle,
  resetButton,
  START_LINE,
  section,
  stillNote,
  title,
  undoButton,
} from "./landing-edit.test-support";
import { test } from "./test";

test.beforeEach(async ({ page }) => {
  await page.clock.install();
});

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
    // The chart library loads in parallel, once for the page: the hero's chart going live shows
    // it has arrived, so this island has had its chance to (wrongly) mount.
    await expect(
      page.locator("#desk .hero-chart-live svg:not(.demo-static)").first(),
    ).toBeAttached();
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

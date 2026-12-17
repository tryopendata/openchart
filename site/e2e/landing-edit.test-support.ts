/**
 * Shared locators and gestures for the landing page's edit section specs: the
 * live chart and its callout, the transaction log, the self-demonstration's
 * readout recorder, and the offsets the log reports.
 */
import { expect, type Locator, type Page } from "@playwright/test";
import { startOffset } from "../src/components/landing/edit/edit-spec";
import { STORAGE_KEY } from "../src/components/landing/edit/edit-state";

export const START_LINE = "Edits appear here";
export const displayOffset = (offset: { dx: number; dy: number }) =>
  JSON.stringify({ dx: Number(offset.dx.toFixed(1)), dy: Number(offset.dy.toFixed(1)) });
export const offsetLine = (offset: { dx: number; dy: number }) =>
  `set /annotations/0/offset ${displayOffset(offset)} +2 more`;
/** Longer than the self-demonstration (2.73s), so a second run would show inside it. */
export const DEMO_WINDOW_MS = 4000;

export const section = (page: Page) => page.locator("#edit");
export const figure = (page: Page) => section(page).locator("figure");
export const liveChart = (page: Page) =>
  section(page).locator("[data-edit-chart] .oc-chart-root svg");
export const callout = (page: Page) => liveChart(page).locator(".oc-annotation-text");
/** The callout's text, the part to grab: the group's box also spans its connector line. */
export const calloutLabel = (page: Page) => callout(page).locator(".oc-annotation-label");
export const readout = (page: Page) => section(page).locator(".edit-log li").first();
export const resetButton = (page: Page) => section(page).getByRole("button", { name: "Reset" });
/** The line that corrects the lede when the chart stays a still. */
export const stillNote = (page: Page) => section(page).locator("[data-still-note]");
/** The transaction rows, newest first. */
export const logRows = (page: Page) => section(page).locator(".edit-log li");
export const undoButton = (page: Page) =>
  section(page).getByRole("button", { name: "Undo", exact: true });
export const title = (page: Page) => liveChart(page).locator(".oc-title");
export const renderedTitle = (page: Page) =>
  title(page).evaluate((element) => {
    const lines = [...element.querySelectorAll("tspan")];
    return lines.length
      ? lines.map((line) => line.textContent).join(" ")
      : (element.textContent ?? "");
  });
export const editor = (page: Page) => section(page).locator("textarea");

export const calloutGeometry = (page: Page) =>
  calloutLabel(page).evaluate((label) => ({
    x: label.getAttribute("x"),
    y: label.getAttribute("y"),
    text: label.textContent,
  }));
export async function expectNudge(page: Page, dy: number) {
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
export async function goLive(page: Page) {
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
export async function centreOf(locator: Locator) {
  // A re-render (a font arriving, the stage settling) swaps the element out for a moment, so wait for a box.
  await expect.poll(() => locator.boundingBox(), "the element has a box on screen").not.toBeNull();
  const box = await locator.boundingBox();
  if (!box) throw new Error("The element lost its box on screen after it had one.");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Clicks an element without moving between press and release, which selects it in edit mode. */
export async function clickCentre(page: Page, locator: Locator) {
  const { x, y } = await centreOf(locator);
  await page.mouse.click(x, y);
}

export async function mouseDrag(
  page: Page,
  from: { x: number; y: number },
  by: { x: number; y: number },
) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 8 });
  await page.mouse.up();
}

/** The mark `recordReadout` puts in its list at the reader's first press. */
export const PRESS = "press";

/**
 * Starts recording every value the readout shows, one sample per frame, so a
 * test can see a move that is over before it looks. The reader's first pointer
 * or key press is recorded too, as `PRESS`, in order with the values.
 */
export async function recordReadout(page: Page) {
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
export const moveStarted = (page: Page) =>
  page.waitForFunction(
    ({ empty, start }) => {
      const text = document.querySelector("#edit .edit-log li:first-child")?.textContent;
      return text && text !== empty && text !== start;
    },
    { empty: START_LINE, start: offsetLine(startOffset) },
    { polling: "raf" },
  );

export const readoutValues = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { readoutValues: string[] }).readoutValues]);

/** Counts runs that begin after the empty log. */
export const runsIn = (values: string[]) =>
  values.filter((value, index) => value !== START_LINE && values[index - 1] === START_LINE).length;

/** The offset committed when the player drops the callout. */
export const DEMO_FAR_POINT = { dx: 150, dy: 84 };

/** The offset a readout line shows. */
export function offsetIn(line: string | null): { dx: number; dy: number } {
  const match = /"dx":(-?\d+(?:\.\d)?),"dy":(-?\d+(?:\.\d)?)/.exec(line ?? "");
  if (!match) throw new Error(`The readout shows no offset: ${line}`);
  return { dx: Number(match[1]), dy: Number(match[2]) };
}

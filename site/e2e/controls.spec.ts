import { readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { test } from "./test";

/**
 * Reader controls on live demos in a real browser: state buttons, Replay, the
 * event log, edit mode, downloads and the no-JavaScript fallback, on the
 * controls fixture page and the motion page.
 */
const FIXTURE = "/fixtures/controls/";

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

const demo = (page: Page, id: string) => page.locator(`.demo[data-demo="${id}"]`);
const liveChart = (page: Page, id: string) => demo(page, id).locator(".demo-live svg.oc-chart");
/** The live chart's graphic, which carries its accessible name (title and data point count). */
const liveGraphic = (page: Page, id: string) =>
  liveChart(page, id).locator('.oc-graphic[role="img"]');

/** Scrolls the demo into view and waits for its live chart. */
async function goLive(page: Page, id: string) {
  const stage = demo(page, id).locator("[data-demo-stage]");
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toHaveAttribute("data-demo-live", "");
}

for (const motion of ["no-preference", "reduce"] as const) {
  test(`choosing a state moves the chart to it, with motion ${motion} @controls`, async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto(FIXTURE);
    await goLive(page, "fixtures/states");
    const before = await liveGraphic(page, "fixtures/states").getAttribute("aria-label");
    expect(before).toBeTruthy();
    const second = demo(page, "fixtures/states").getByRole("button", { name: "2019 to 2021" });
    await second.click();
    await expect(second).toHaveAttribute("aria-pressed", "true");
    await expect(
      demo(page, "fixtures/states").getByRole("button", { name: "2019 to 2024" }),
    ).toHaveAttribute("aria-pressed", "false");
    await expect(liveGraphic(page, "fixtures/states")).not.toHaveAttribute(
      "aria-label",
      before ?? "",
    );
    expect(errors).toEqual([]);
  });
}

test("the chosen state survives a switch of the site theme @controls", async ({ page }) => {
  await page.goto(FIXTURE);
  await goLive(page, "fixtures/states");
  await demo(page, "fixtures/states").getByRole("button", { name: "2019 to 2021" }).click();
  const chosen = await liveGraphic(page, "fixtures/states").getAttribute("aria-label");
  expect(chosen).toBeTruthy();
  const themeBefore = await liveChart(page, "fixtures/states").getAttribute("data-theme");
  await page.locator("[data-theme-toggle]").click();
  await expect(liveChart(page, "fixtures/states")).not.toHaveAttribute(
    "data-theme",
    themeBefore ?? "",
  );
  await expect(liveGraphic(page, "fixtures/states")).toHaveAttribute("aria-label", chosen ?? "");
  await expect(
    demo(page, "fixtures/states").getByRole("button", { name: "2019 to 2021" }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("Replay keeps the stage live with no console error @controls", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/docs/behavior/motion/");
  const replayDemo = page.locator(".demo:has([data-demo-replay])").first();
  const stage = replayDemo.locator("[data-demo-stage]");
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toHaveAttribute("data-demo-live", "");
  // Mark the chart's host, so the test can tell a fresh mount from no mount at all.
  await replayDemo
    .locator(".demo-live")
    .evaluate((host) => host.setAttribute("data-before-replay", ""));
  await replayDemo.getByRole("button", { name: "Replay" }).click();
  await expect(replayDemo.locator(".demo-live[data-before-replay]")).toHaveCount(0);
  await expect(stage).toHaveAttribute("data-demo-live", "");
  await expect(replayDemo.locator(".demo-live")).toHaveCount(1);
  await expect(replayDemo.locator(".demo-live svg.oc-chart")).toBeVisible();
  expect(errors).toEqual([]);
});

test("clicking a bar adds an event log entry naming the click @controls", async ({ page }) => {
  await page.goto(FIXTURE);
  await goLive(page, "fixtures/events");
  const log = demo(page, "fixtures/events").locator("[data-demo-events]");
  await expect(log).toBeVisible();
  await demo(page, "fixtures/events").locator(".demo-live [data-mark-id]").first().click();
  await expect(log.locator("li")).toHaveCount(1);
  await expect(log.locator("li").first()).toHaveText(/^onMarkClick: country \S/);
});

test("in edit mode, Tab to the annotation and ArrowRight logs an edit @controls", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto(FIXTURE);
  await goLive(page, "fixtures/edit");
  const edit = demo(page, "fixtures/edit");
  await expect(edit.locator(".demo-live .oc-annotation")).toBeVisible();
  const log = edit.locator("[data-demo-events] li");
  // In edit mode the chart keeps focus and Tab moves the selection through its
  // editable elements in order (title, subtitle, then the annotation), each
  // reported through onSelect into the log.
  await liveChart(page, "fixtures/edit").focus();
  for (const element of ["/chrome/title", "/chrome/subtitle", "/annotations/0"]) {
    await page.keyboard.press("Tab");
    await expect(log.first()).toHaveText(`onSelect: ${element}`);
  }
  await page.keyboard.press("ArrowRight");
  await expect(log.filter({ hasText: /^onEdit: / })).toHaveCount(1);
  await expect(edit.locator("[data-demo-controls-status]")).toHaveText("Edit applied.");
  await expect(edit.locator(".demo-live .oc-annotation").first()).toContainText("Peak: 8.5%");
  expect(errors).toEqual([]);
});

test("Download SVG and Download CSV save the live chart's files @controls", async ({ page }) => {
  await page.goto(FIXTURE);
  await goLive(page, "fixtures/export");
  const exportDemo = demo(page, "fixtures/export");

  const svgDownload = page.waitForEvent("download");
  await exportDemo.getByRole("button", { name: "Download SVG" }).click();
  const svg = await svgDownload;
  expect(svg.suggestedFilename()).toBe("fixtures-export.svg");
  expect(await readFile(await svg.path(), "utf8")).toMatch(/^<svg/);

  const csvDownload = page.waitForEvent("download");
  await exportDemo.getByRole("button", { name: "Download CSV" }).click();
  const csv = await csvDownload;
  expect(csv.suggestedFilename()).toBe("fixtures-export.csv");
  const [header, ...rows] = (await readFile(await csv.path(), "utf8")).trim().split("\n");
  expect(header).toBe("country,population");
  expect(rows).toHaveLength(10);
});

test("Download PNG saves a PNG image under the demo id @controls", async ({ page }) => {
  await page.goto(FIXTURE);
  await goLive(page, "fixtures/export");
  const pngDownload = page.waitForEvent("download");
  await demo(page, "fixtures/export").getByRole("button", { name: "Download PNG" }).click();
  const png = await pngDownload;
  expect(png.suggestedFilename()).toBe("fixtures-export.png");
  const signature = [...(await readFile(await png.path())).subarray(0, 8)];
  expect(signature).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
});

test("revealing the controls moves nothing below them @controls", async ({ page }) => {
  // Record where each caption sits in its figure before any script reveals a control.
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const offsets: Record<string, number> = {};
      for (const element of document.querySelectorAll<HTMLElement>(".demo[data-demo]")) {
        const figure = element.querySelector("figure");
        const caption = element.querySelector("figcaption");
        if (!figure || !caption) continue;
        offsets[element.dataset.demo ?? ""] =
          caption.getBoundingClientRect().top - figure.getBoundingClientRect().top;
      }
      (window as unknown as { captionOffsets: Record<string, number> }).captionOffsets = offsets;
    });
  });
  await page.goto(FIXTURE);
  for (const id of ["fixtures/states", "fixtures/events", "fixtures/export"]) {
    await goLive(page, id);
    await expect(
      demo(page, id).locator(".demo-controls button, [data-demo-events]").first(),
    ).toBeVisible();
    const [before, after] = await demo(page, id).evaluate((element) => {
      const figure = element.querySelector("figure");
      const caption = element.querySelector("figcaption");
      const offsets = (window as unknown as { captionOffsets: Record<string, number> })
        .captionOffsets;
      const now =
        (caption?.getBoundingClientRect().top ?? 0) - (figure?.getBoundingClientRect().top ?? 0);
      return [offsets[element.getAttribute("data-demo") ?? ""], now];
    });
    expect(after, id).toBe(before);
  }
});

for (const [path, id, count] of [
  [FIXTURE, "fixtures/states", 2],
  ["/examples/earthquake-camera-tour/", "maps/earthquake-tour", 6],
] as const) {
  test(`at 390 wide every state button of ${id} sits inside the controls row @controls`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await goLive(page, id);
    const row = await demo(page, id).locator(".demo-controls-row").boundingBox();
    if (!row) throw new Error(`${id} has no visible controls row`);
    const buttons = demo(page, id).locator("[data-demo-state]");
    await expect(buttons).toHaveCount(count);
    const boxes = await buttons.evaluateAll((all) =>
      all.map((button) => {
        const { left, right, top, bottom } = button.getBoundingClientRect();
        return { left, right, top, bottom };
      }),
    );
    for (const box of boxes) {
      expect(box.left, JSON.stringify(box)).toBeGreaterThanOrEqual(row.x);
      expect(box.right, JSON.stringify(box)).toBeLessThanOrEqual(row.x + row.width);
      expect(box.bottom, JSON.stringify(box)).toBeLessThanOrEqual(row.y + row.height);
      expect(box.right, "inside the viewport").toBeLessThanOrEqual(390);
    }
  });
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("no demo control shows, the event log is hidden and the static chart shows @controls", async ({
    page,
  }) => {
    await page.goto(FIXTURE);
    const demos = page.locator(".demo");
    expect(await demos.count()).toBeGreaterThan(0);
    await expect(demos.locator("button:visible")).toHaveCount(0);
    for (const id of ["fixtures/events", "fixtures/edit"]) {
      await expect(demo(page, id).locator("[data-demo-events]")).toBeHidden();
    }
    for (const id of ["fixtures/states", "fixtures/export"]) {
      await expect(demo(page, id).locator("svg.demo-static:visible")).toHaveCount(1);
    }
  });
});

test("the chart sequence navigates by time and step without remounting @controls", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const id = "behavior/chart-sequence";
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/docs/behavior/sequences/");
  await goLive(page, id);
  const group = demo(page, id).getByRole("group", { name: "Chart timeline" });
  const time = group.getByRole("slider");
  await expect(time).toHaveAttribute("max", "10900");
  await group.getByRole("button", { name: "Play", exact: true }).click();
  await group.getByRole("button", { name: "Pause", exact: true }).click();
  await group.getByRole("button", { name: /zoom/i }).click();
  await expect(time).toHaveValue("8000");
  await expect(liveChart(page, id).locator(".oc-annotation-label")).toHaveText([
    "2019–22",
    "2021 rebound",
  ]);
  await time.press("Home");
  await expect(time).toHaveValue("0");
  await group.getByRole("button", { name: "Full chart" }).click();
  await expect(liveChart(page, id).locator(".oc-annotation-label")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("chart sequence buttons animate, reverse and yield to the slider @controls", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
  await page.goto("/docs/behavior/sequences/");
  const id = "behavior/chart-sequence";
  await goLive(page, id);
  const group = demo(page, id).getByRole("group", { name: "Chart timeline" });
  const slider = group.getByRole("slider");
  const button = (name: string) => group.getByRole("button", { name, exact: true });
  const coal = liveChart(page, id).locator('.oc-mark-line[data-key="Coal"] path');
  const start = await coal.getAttribute("d");
  await page.clock.pauseAt(new Date("2026-01-01T12:01:00Z"));
  // Reverse before the first frame. The player is still on the base, so it
  // won't emit another snapshot to update the selected button.
  await button("Zoom in").press("Enter");
  await button("Full chart").press("Enter");
  await expect(button("Full chart")).toHaveAttribute("aria-pressed", "true");
  await expect(slider).toHaveValue("0");
  await button("Mark 2019–22").press("Enter");
  await page.clock.runFor(192);
  const opacity = Number(
    await liveChart(page, id).locator("rect.oc-annotation-range").getAttribute("opacity"),
  );
  expect(opacity).toBeGreaterThan(0);
  expect(opacity).toBeLessThan(1);
  await page.clock.fastForward(1100);
  await expect(slider).toHaveValue("3400");
  await button("Only coal").press("Enter");
  await page.clock.runFor(384);
  const halfway = await coal.getAttribute("d");
  expect(halfway).not.toBe(start);
  await page.clock.fastForward(1100);
  await expect(slider).toHaveValue("5800");
  expect(await coal.getAttribute("d")).not.toBe(halfway);
  await button("Zoom in").press("Enter");
  await page.clock.runFor(400);
  const moving = Number(await slider.inputValue());
  expect(moving).toBeGreaterThan(7000);
  expect(moving).toBeLessThan(8000);
  await button("Only coal").press("Enter");
  await page.clock.runFor(160);
  expect(Number(await slider.inputValue())).toBeLessThan(moving);
  await slider.press("End");
  await page.clock.fastForward(2000);
  await expect(slider).toHaveValue("10900");
  await expect(button("Return to chart")).toHaveAttribute("aria-pressed", "true");
  await button("Zoom in").press("Enter");
  await page.clock.runFor(192);
  expect(Number(await slider.inputValue())).toBeGreaterThan(10000);
  expect(Number(await slider.inputValue())).toBeLessThan(10900);
  await page.clock.fastForward(1200);
  await expect(slider).toHaveValue("8000");
  await button("Full chart").press("Enter");
  await page.clock.runFor(240);
  expect(await coal.getAttribute("d")).not.toBe(start);
  await page.clock.fastForward(1500);
  await expect(slider).toHaveValue("0");
  expect(await coal.getAttribute("d")).toBe(start);
  await expect(button("Full chart")).toBeFocused();
});

test("chart sequence buttons settle immediately with reduced motion @controls", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/docs/behavior/sequences/");
  const id = "behavior/chart-sequence";
  await goLive(page, id);
  const group = demo(page, id).getByRole("group", { name: "Chart timeline" });
  await group.getByRole("button", { name: "Zoom in" }).press("Enter");
  expect(await group.getByRole("slider").inputValue()).toBe("8000");
  await expect(group.getByRole("button", { name: "Play", exact: true })).toBeDisabled();
  await expect(liveChart(page, id).locator(".oc-annotation-label")).toHaveText([
    "2019–22",
    "2021 rebound",
  ]);
});

test("the sequence guide pans between regions and resizes yearly bars @controls", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
  await page.goto("/docs/behavior/sequences/");
  const map = "maps/earthquake-tour";
  const camera = demo(page, map).locator(".demo-live [data-oc-map-camera]");
  await goLive(page, map);
  await page.clock.pauseAt(new Date("2026-01-01T12:01:00Z"));
  await demo(page, map).getByRole("button", { name: "Mainland Asia" }).press("Enter");
  await page.clock.runFor(160);
  const midway = await camera.getAttribute("transform");
  expect(midway).toContain("scale");
  await page.clock.runFor(1400);
  await expect(camera).toHaveAttribute("transform", /scale/);
  expect(await camera.getAttribute("transform")).not.toBe(midway);
  await demo(page, map).getByRole("button", { name: "World", exact: true }).press("Enter");
  await page.clock.runFor(1400);
  await expect(camera).not.toHaveAttribute("transform");
  await page.clock.resume();

  const bars = "behavior/generation-by-year";
  await goLive(page, bars);
  await page.clock.pauseAt(new Date("2026-01-01T12:02:00Z"));
  const width = () =>
    liveChart(page, bars)
      .locator(".oc-mark-rect")
      .first()
      .evaluate((mark) => mark.getBoundingClientRect().width);
  const before = await width();
  await demo(page, bars).getByRole("button", { name: "2023", exact: true }).press("Enter");
  await page.clock.runFor(160);
  const moving = await width();
  await page.clock.runFor(1400);
  const after = await width();
  expect(moving).toBeLessThan(before);
  expect(moving).toBeGreaterThan(after);
  expect(after / before).toBeCloseTo(16.2 / 31.2, 2);
  await expect(liveChart(page, bars).locator(".oc-mark-label")).toHaveText([
    "16.2",
    "43.5",
    "18.6",
    "5.8",
    "10.1",
    "5.8",
  ]);
  expect(errors).toEqual([]);
});

test("the sequence clock advances to Zoom from the opening and Pause holds the frame @controls", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
  await page.goto("/docs/behavior/sequences/");
  const id = "behavior/chart-sequence";
  await goLive(page, id);
  const group = demo(page, id).getByRole("group", { name: "Chart timeline" });
  const slider = group.getByRole("slider");
  await page.clock.pauseAt(new Date("2026-01-01T12:01:00Z"));
  await group.getByRole("button", { name: "Zoom in" }).press("Enter");
  await page.clock.runFor(240);
  const first = Number(await slider.inputValue());
  expect(first).toBeGreaterThan(0);
  await page.clock.runFor(240);
  const second = Number(await slider.inputValue());
  expect(second).toBeGreaterThan(first);
  expect(second).toBeLessThan(8000);
  await group.getByRole("button", { name: "Pause" }).press("Enter");
  await page.clock.fastForward(2000);
  await expect(slider).toHaveValue(String(second));
  await expect(group.getByRole("button", { name: "Only coal" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

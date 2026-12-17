/**
 * The motion section's playback figure: it leads the section, plays when seen,
 * and its controls work. Runs on the desktop and mobile projects.
 */
import { expect, type Page } from "@playwright/test";
import { LIVE_UNAVAILABLE_TEXT, NO_SCRIPT_TEXT } from "../src/components/shared/StillNote";
import { sidewaysOverflow } from "./layout";
import { test } from "./test";

const section = (page: Page) => page.locator("#motion");
const figure = (page: Page) => section(page).locator("[data-playback-figure]");
const readout = (page: Page) => figure(page).locator('[class$="-readout"]');
/** The line that corrects the lede when the playback stays a still. */
const stillNote = (page: Page) => section(page).locator("[data-still-note]");
const toggle = (page: Page) => figure(page).getByRole("button", { name: /^(Play|Pause)$/ });

test("the playback figure comes before the payroll bench", async ({ page }) => {
  await page.goto("/");
  const order = await section(page).evaluate((element) => {
    const playback = element.querySelector("[data-playback-figure]");
    const bench = element.querySelector(".motion-chart");
    if (!playback || !bench) return "missing";
    return playback.compareDocumentPosition(bench) & Node.DOCUMENT_POSITION_FOLLOWING
      ? "playback-first"
      : "bench-first";
  });
  expect(order).toBe("playback-first");
});

test("playback starts when seen, pauses, and scrubs", async ({ page }) => {
  await page.goto("/");
  const heightBefore = await figure(page).evaluate(
    (element) => element.getBoundingClientRect().height,
  );
  await figure(page).scrollIntoViewIfNeeded();
  await expect(toggle(page)).toHaveAccessibleName("Pause");
  const first = await readout(page).textContent();
  await expect(readout(page)).not.toHaveText(first ?? "", { timeout: 10_000 });
  const heightAfter = await figure(page).evaluate(
    (element) => element.getBoundingClientRect().height,
  );
  expect(Math.abs(heightAfter - heightBefore)).toBeLessThanOrEqual(2);

  await toggle(page).click();
  await expect(toggle(page)).toHaveAccessibleName("Play");
  const held = await readout(page).textContent();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await expect(readout(page)).toHaveText(held ?? "");

  const scrubber = figure(page).getByRole("slider", { name: "Time" });
  await scrubber.focus();
  await page.keyboard.press("ArrowRight");
  await expect(readout(page)).not.toHaveText(held ?? "");
  const { scroll, past } = await sidewaysOverflow(page);
  expect(scroll).toBeLessThanOrEqual(1);
  expect(past).toBeLessThanOrEqual(1);
});

test("with reduced motion the playback does not start by itself and the controls still work", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await figure(page).scrollIntoViewIfNeeded();
  await expect(toggle(page)).toHaveAccessibleName("Play");
  const scrubber = figure(page).getByRole("slider", { name: "Time" });
  const before = await readout(page).textContent();
  await scrubber.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(readout(page)).not.toHaveText(before ?? "");
});

// The widths each still is laid out for: there its axes are the live chart's.
const STILL_WIDTHS = [390, 640, 1024];

test("the still and the live chart use the same axis ticks", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "sets its own viewports");
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of STILL_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const ticks = (kind: string) => figure(page).locator(`svg${kind}:visible .oc-axis-tick`);
    const stillTicks = await ticks(".demo-static").allTextContents();
    expect(stillTicks.length, `ticks at ${width}px`).toBeGreaterThan(0);
    await figure(page).scrollIntoViewIfNeeded();
    await expect(toggle(page)).toHaveAccessibleName("Play");
    await expect(ticks(":not(.demo-static)"), `ticks at ${width}px`).toHaveText(stillTicks);
  }
});

test("the still names its year and countries and never renders smaller than the live chart", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "sets its own viewports");
  await page.route("**/*.js", (route) => route.abort());
  for (const width of [390, 640, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const still = figure(page).locator("svg.demo-static:visible");
    await expect(still).toHaveCount(1);
    await expect(still).toContainText("2022");
    await expect(still).toContainText("China");
    const tick = still.locator("text.oc-axis-tick").first();
    const scale = await tick.evaluate((element: SVGTextElement) => element.getScreenCTM()?.a ?? 0);
    expect(scale, `still text scale at ${width}px`).toBeGreaterThanOrEqual(0.95);
  }
});

test("when the playback's data does not load, the still stays and a line says so", async ({
  page,
}) => {
  const loadFailed = page.waitForEvent("console", (message) =>
    message.text().includes("playback chart could not be loaded"),
  );
  await page.route(/\/_astro\/playback\.[^/]+\.js$/, (route) => route.abort());
  await page.goto("/");
  await figure(page).scrollIntoViewIfNeeded();
  await loadFailed;
  await expect(stillNote(page)).toBeVisible();
  await expect(stillNote(page)).toHaveText(LIVE_UNAVAILABLE_TEXT);
  await expect(figure(page).locator("svg.demo-static:visible")).toHaveCount(1);
  await expect(toggle(page)).toHaveCount(0);
});

test("once the playback is live the still line stays hidden", async ({ page }) => {
  await page.goto("/");
  await figure(page).scrollIntoViewIfNeeded();
  await expect(toggle(page)).toBeVisible();
  await expect(stillNote(page)).toBeHidden();
});

test("without JavaScript a line under the playback says it is a still", async ({
  browser,
}, testInfo) => {
  const context = await browser.newContext({ ...testInfo.project.use, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(stillNote(page)).toBeVisible();
  await expect(stillNote(page)).toHaveText(NO_SCRIPT_TEXT);
  await context.close();
});

test.describe("the payroll demo player", () => {
  const bench = (page: Page) => section(page).locator(".motion-bench-layout");
  const months = (page: Page) => bench(page).locator("[data-motion-months]");
  const liveChart = (page: Page) => bench(page).locator(".motion-chart svg:not(.demo-static)");
  const control = (page: Page, name: string) =>
    bench(page).getByRole("button", { name: `${name} demo`, exact: true });

  async function openWithHeldClock(page: Page) {
    await page.clock.install();
    await page.goto("/");
    await page.clock.pauseAt(new Date(Date.now() + 1000));
  }

  async function seePlayback(page: Page) {
    await figure(page).scrollIntoViewIfNeeded();
    await page.clock.runFor(100);
    await expect(toggle(page)).toHaveAccessibleName("Pause");
  }

  async function seeBench(page: Page) {
    await bench(page).scrollIntoViewIfNeeded();
    await page.clock.runFor(100);
    await expect(bench(page).locator(".motion-chart svg:not(.demo-static)").first()).toBeVisible();
    await expect
      .poll(() =>
        bench(page).evaluate(
          (element) =>
            !document.documentElement.hasAttribute("data-motion-ready") ||
            element.closest("[data-reveal]")?.hasAttribute("data-revealed"),
        ),
      )
      .toBe(true);
    await page.clock.runFor(100);
    await expect
      .poll(() =>
        bench(page).evaluate(
          (element) =>
            (element.closest("[data-reveal]") ?? element)
              .getAnimations({ subtree: true })
              .filter(
                (animation) =>
                  animation instanceof CSSTransition && animation.playState === "running",
              ).length,
        ),
      )
      .toBe(0);
    await page.clock.runFor(100);
  }

  async function playerControl(page: Page, name: string) {
    const button = control(page, name);
    await expect
      .poll(
        async () => {
          await page.clock.runFor(100);
          return button.count();
        },
        { intervals: [0] },
      )
      .toBe(1);
    await expect(button).toBeVisible();
    return button;
  }

  /** The 2024 payrolls the bench draws, in order: it shows January through June or July. */
  const PAYROLLS = [
    { month: "Jan", name: "January", jobs: 353 },
    { month: "Feb", name: "February", jobs: 275 },
    { month: "Mar", name: "March", jobs: 303 },
    { month: "Apr", name: "April", jobs: 175 },
    { month: "May", name: "May", jobs: 272 },
    { month: "Jun", name: "June", jobs: 206 },
    { month: "Jul", name: "July", jobs: 114 },
  ] as const;

  /**
   * The live chart as drawn, left to right: its subtitle's SVG lines rejoined
   * however it wraps (and whether every line sits inside the chart), each bar's
   * accessible month and value, the value written on it, and the value its top
   * reads against the 0 and 400 gridlines.
   */
  function drawnPayrolls(page: Page) {
    return liveChart(page).evaluate((svg) => {
      const subtitle = svg.querySelector(".oc-subtitle");
      const spans = subtitle ? [...subtitle.querySelectorAll("tspan")] : [];
      const lines = spans.length > 0 ? spans : subtitle ? [subtitle] : [];
      const chart = svg.getBoundingClientRect();
      const gridline = (value: number) =>
        Number(svg.querySelector(`.oc-gridline[data-tick-key="${value}"]`)?.getAttribute("y1"));
      const zero = gridline(0);
      const top = gridline(400);
      const leftToRight = (selector: string) =>
        [...svg.querySelectorAll<SVGGraphicsElement>(selector)]
          .map((element) => ({ element, x: element.getBBox().x }))
          .sort((a, b) => a.x - b.x)
          .map(({ element }) => element);
      const bars = leftToRight(".oc-mark-rect");
      return {
        subtitle: lines.map((line) => line.textContent).join(" "),
        subtitleInside: lines.every((line) => {
          const box = line.getBoundingClientRect();
          return (
            box.width > 0 &&
            box.left >= chart.left &&
            box.right <= chart.right &&
            box.top >= chart.top &&
            box.bottom <= chart.bottom
          );
        }),
        bars: bars.map((bar) => bar.getAttribute("aria-label")),
        labels: leftToRight(".oc-mark-label").map((label) => label.textContent),
        drawn: bars.map((bar) => {
          const shape = bar.firstElementChild as SVGGraphicsElement;
          return Math.round(((zero - shape.getBBox().y) / (zero - top)) * 400);
        }),
      };
    });
  }

  async function expectMonth(page: Page, month: "June" | "July") {
    const rows = PAYROLLS.slice(0, PAYROLLS.findIndex((row) => row.name === month) + 1);
    await expect(months(page)).toHaveText(`Showing January to ${month}`);
    await expect(liveChart(page).locator(".oc-subtitle")).toBeVisible();
    await expect
      .poll(
        async () => {
          await page.clock.runFor(16);
          return drawnPayrolls(page);
        },
        { intervals: [0] },
      )
      .toEqual({
        subtitle: `Change in nonfarm payrolls, thousands, January to ${month}`,
        subtitleInside: true,
        bars: rows.map((row) => `${row.month}: ${row.jobs}`),
        labels: rows.map((row) => String(row.jobs)),
        drawn: rows.map((row) => row.jobs),
      });
    await expect(months(page)).toHaveText(`Showing January to ${month}`);
  }

  test("adds exactly one month in view after playback ends, then stays on July", async ({
    page,
  }) => {
    await openWithHeldClock(page);
    await page.clock.runFor(10_000);
    await expect(months(page)).toHaveText("Showing January to June");
    await seePlayback(page);
    await seeBench(page);
    await page.clock.runFor(3_000);
    await expect(toggle(page)).toHaveAccessibleName("Pause");
    await expectMonth(page, "June");
    await page.clock.runFor(15_000);
    await expect(toggle(page)).toHaveAccessibleName("Play");
    await expect(readout(page)).toHaveText("2022");
    await playerControl(page, "Pause");
    await playerControl(page, "Replay");
    await expectMonth(page, "July");
    await bench(page).getByText("View the spec").click();
    await expect(bench(page).locator("[data-motion-excerpt] [data-changed]")).toHaveText([
      '  "data": [ … 7 rows ],\n',
    ]);
    await page.clock.runFor(10_000);
    await expectMonth(page, "July");
    await expect(bench(page).locator(".demo-pointer")).toHaveCount(0);
  });

  test("holds offscreen after playback ends and plays when the bench returns", async ({ page }) => {
    await openWithHeldClock(page);
    await seePlayback(page);
    await seeBench(page);
    await page.locator("#desk").scrollIntoViewIfNeeded();
    await page.clock.runFor(20_000);
    await expect(toggle(page)).toHaveAccessibleName("Play");
    await playerControl(page, "Pause");
    await page.clock.runFor(10_000);
    await expect(months(page)).toHaveText("Showing January to June");
    await seeBench(page);
    await playerControl(page, "Pause");
    await playerControl(page, "Replay");
    await expectMonth(page, "July");
  });

  test("Pause holds June, Play continues, and Replay resets and adds one month again", async ({
    page,
  }) => {
    await openWithHeldClock(page);
    await seePlayback(page);
    await toggle(page).click();
    await seeBench(page);
    await (await playerControl(page, "Pause")).click();
    await page.clock.runFor(10_000);
    await expectMonth(page, "June");
    await control(page, "Play").click();
    await playerControl(page, "Replay");
    await expectMonth(page, "July");
    await control(page, "Replay").click();
    await expectMonth(page, "June");
    await playerControl(page, "Replay");
    await expectMonth(page, "July");
    await expect(control(page, "Replay")).toBeVisible();
    await bench(page).getByRole("button", { name: "Next month", exact: true }).click();
    await expect(months(page)).toHaveText("Showing January to August");
  });

  test("reader input before the lazy player loads cancels self-play and its slot keeps the figure fixed", async ({
    page,
  }) => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/_astro\/MotionReplayDemo\.[^/]+\.js$/, async (route) => {
      await held;
      await route.continue();
    });
    await openWithHeldClock(page);
    await seePlayback(page);
    await seeBench(page);
    await bench(page).getByText("View the spec").click();
    const box = () =>
      bench(page).evaluate((element) => {
        const figure = element.closest("figure");
        const rect = figure?.getBoundingClientRect();
        return rect
          ? { x: rect.x, y: rect.y + scrollY, width: rect.width, height: rect.height }
          : null;
      });
    await expect(bench(page).locator("[data-demo-control]")).toHaveCount(0);
    const before = await box();
    expect(before).not.toBeNull();
    await figure(page)
      .getByRole("button", { name: "Pause", exact: true })
      .evaluate((button: HTMLElement) => button.click());
    release();
    await playerControl(page, "Replay");
    await page.clock.runFor(10_000);
    await expectMonth(page, "June");
    await expect(bench(page).locator("[data-motion-excerpt] [data-changed]")).toHaveCount(0);
    expect(await box()).toEqual(before);
    await control(page, "Replay").click();
    await playerControl(page, "Replay");
    await expectMonth(page, "July");
  });

  test("reader input while waiting for the first playback cancels self-play", async ({ page }) => {
    await openWithHeldClock(page);
    await seePlayback(page);
    await seeBench(page);
    await bench(page).getByRole("radio", { name: "subtle", exact: true }).check();
    await page.clock.runFor(25_000);
    await expectMonth(page, "June");
    await expect(control(page, "Replay")).toBeVisible();
    await bench(page).getByText("View the spec").click();
    await expect(bench(page).locator("[data-motion-excerpt] [data-changed]")).toHaveText([
      '  "animation": "subtle"\n',
    ]);
  });

  test("reduced motion keeps June and never offers a player control", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openWithHeldClock(page);
    await figure(page).scrollIntoViewIfNeeded();
    await expect(toggle(page)).toHaveAccessibleName("Play");
    await figure(page).getByRole("slider", { name: "Time" }).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(readout(page)).toHaveText("2020");
    await seeBench(page);
    await page.clock.runFor(30_000);
    await expectMonth(page, "June");
    await expect(bench(page).locator("[data-demo-control]")).toHaveCount(0);
  });
});

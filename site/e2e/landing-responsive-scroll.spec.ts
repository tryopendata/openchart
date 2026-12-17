/**
 * The responsive frame narrows with the scroll: at 1440x900 with motion on it
 * is full width as the section arrives, narrower mid-way and compact before it
 * leaves, and it widens again on the way back. The reader's first width key or
 * sideways drag on the handle ends that for the page view; a bare click does
 * not. With reduced motion, under 1024px wide and under 700px tall, the scroll
 * never moves it. Positions are set by where the figure's top sits in the
 * viewport, as a share of its height, so the tests do not depend on the
 * sections above. Content above that grows is re-measured page-wide, before
 * the frame hydrates too, which the styles pin above the section shows.
 */
import { expect, type Page } from "@playwright/test";
import { test } from "./test";

const WIDE = { width: 1440, height: 900 };
const FOLLOW_HINT =
  "The frame follows your scroll until you drag its right edge or use the arrow keys on it.";
const HANDLE_HINT = "Drag the frame's right edge, or focus it and use the arrow keys.";

/**
 * Where the figure's top sits, as a share of the viewport's height, at each
 * stage. The link runs from 0.70 (full) to 0.12 (narrowest); the frame holds
 * full until 0.61 and is narrowest from 0.21.
 */
const ARRIVING = 0.8;
const MIDWAY = 0.41;
const LEAVING = 0.1;

const section = (page: Page) => page.locator("#responsive");
const figure = (page: Page) => section(page).locator(".resize-figure");
const slider = (page: Page) => section(page).getByRole("slider", { name: "Chart width" });
const hint = (page: Page) => section(page).locator("[data-resize-hint]");
const breakpoint = (page: Page) => section(page).locator("[data-resize-breakpoint]");
/** The live region inside the breakpoint label: it holds the label only while the reader owns the width. */
const announcement = (page: Page) => breakpoint(page).locator("[data-resize-announce]");
const numberOf = async (page: Page, attribute: string) =>
  Number(await slider(page).getAttribute(attribute));
const widthNow = (page: Page) => numberOf(page, "aria-valuenow");
const fullWidth = (page: Page) => numberOf(page, "aria-valuemax");

test.beforeEach(({ page: _page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "sets its own desktop viewport");
});

/** The frame's drawn width, border included; it trails the slider's value while the first step eases. */
const drawnWidth = (page: Page) =>
  section(page)
    .locator("[data-resize-frame]")
    .evaluate((element) => element.getBoundingClientRect().width);

/**
 * Arms the frame to measure its next width transition inside the task that starts it: the drawn
 * width as the transition begins and `at` ms into its run. The transition is then finished, so the
 * frame is at rest. Reading the frame from the test instead races the clock, since the curve
 * covers nearly all of its distance in the first 150ms and the page can stop easing (the scroll
 * takes over after EASE_IN_MS) before a slow runner's next call lands.
 */
async function measureNextWidthTransition(page: Page, at: number) {
  await section(page)
    .locator("[data-resize-frame]")
    .evaluate((element, ms) => {
      element.addEventListener(
        "transitionrun",
        (event) => {
          if ((event as TransitionEvent).propertyName !== "width") return;
          const run = element
            .getAnimations()
            .find(
              (animation) =>
                animation instanceof CSSTransition && animation.transitionProperty === "width",
            );
          if (!run) return;
          run.pause();
          run.currentTime = 0;
          const start = element.getBoundingClientRect().width;
          run.currentTime = ms;
          const during = element.getBoundingClientRect().width;
          run.finish();
          element.setAttribute("data-width-samples", JSON.stringify({ start, during }));
        },
        { once: true },
      );
    }, at);
}

/** The widths `measureNextWidthTransition` took, once the transition has started. */
async function transitionSamples(page: Page) {
  const frame = section(page).locator("[data-resize-frame]");
  await expect(frame).toHaveAttribute("data-width-samples", /.+/);
  const raw = (await frame.getAttribute("data-width-samples")) ?? "{}";
  return JSON.parse(raw) as { start: number; during: number };
}

/** Waits until the frame is drawn at the slider's value, so the handle is where a pointer would find it. */
async function frameAtRest(page: Page) {
  const value = await widthNow(page);
  // The frame's 1px border sits outside the chart's box.
  await expect.poll(() => drawnWidth(page)).toBe(value + 2);
}

/** Resolves after the browser has painted twice, so scroll-driven work has run. */
async function settle(page: Page) {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

/** Scrolls so the figure's top is `share` of the viewport's height down from its top. */
async function placeFigure(page: Page, share: number) {
  await figure(page).evaluate((element, at) => {
    const target = window.innerHeight * at;
    window.scrollBy({ top: element.getBoundingClientRect().top - target, behavior: "instant" });
  }, share);
  await settle(page);
}

/** Resolves once the web fonts have loaded, after the page's own font callbacks (a ScrollTrigger refresh). */
const fontsLoaded = (page: Page) => page.evaluate(() => document.fonts.ready.then(() => undefined));

/**
 * Waits until GSAP has loaded. The hero's demo control appears only once it has,
 * and until then the frame is the reader's at any window size, so a check that
 * the scroll leaves the width alone would pass before the link could come on.
 */
const motionLoaded = (page: Page) =>
  expect(page.locator("#desk").getByRole("button", { name: / demo$/ })).toBeAttached();

/** Opens the page and waits for the island to hydrate, its live chart and the web fonts. */
async function openFrame(page: Page) {
  await page.goto("/");
  await section(page).scrollIntoViewIfNeeded();
  await expect(section(page).locator("astro-island[ssr]")).toHaveCount(0);
  await expect(slider(page)).toBeVisible();
  await expect(section(page).locator("[data-resize-frame] svg:not(.demo-static)")).toBeAttached();
  await fontsLoaded(page);
}

/** Opens the page with the scroll driving the frame, parked where the section arrives. */
async function openFollowing(page: Page) {
  await openFrame(page);
  await expect(hint(page)).toHaveText(FOLLOW_HINT);
  await placeFigure(page, ARRIVING);
  await expect.poll(() => widthNow(page)).toBe(await fullWidth(page));
}

/** Scrolls through every stage and checks the width never leaves `width`. */
async function expectScrollLeaves(page: Page, width: number) {
  for (const share of [ARRIVING, MIDWAY, LEAVING, MIDWAY]) {
    await placeFigure(page, share);
    expect(await widthNow(page), `width with the figure's top at ${share} of the viewport`).toBe(
      width,
    );
  }
}

/** Widens the window back over the follow query and checks the scroll takes the frame again. */
async function expectFollowsAgainAt(page: Page) {
  await page.setViewportSize(WIDE);
  await expect(hint(page)).toHaveText(FOLLOW_HINT);
  await placeFigure(page, LEAVING);
  await expect(breakpoint(page)).toHaveText("compact");
}

test("the frame is full as the section arrives, narrower mid-way and compact before it leaves", async ({
  page,
}) => {
  await page.setViewportSize(WIDE);
  await openFollowing(page);
  const full = await fullWidth(page);
  const narrowest = await numberOf(page, "aria-valuemin");
  await expect(breakpoint(page)).toHaveText("full");

  await placeFigure(page, MIDWAY);
  await expect.poll(() => widthNow(page)).toBeLessThan(full);
  const midway = await widthNow(page);
  expect(midway).toBeGreaterThan(narrowest);
  await expect(section(page).locator("[data-resize-width]")).toHaveText(`${midway} pixels wide`);

  await placeFigure(page, LEAVING);
  await expect.poll(() => widthNow(page)).toBe(narrowest);
  await expect(breakpoint(page)).toHaveText("compact");
  await frameAtRest(page);
  // The scroll's changes are not read out; only the reader's own are.
  await expect(announcement(page)).toHaveText("");
});

test("the reader's first width change is announced", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await openFollowing(page);
  // The live region is in place, and quiet, before the reader changes anything.
  await expect(announcement(page)).toHaveAttribute("aria-live", "polite");
  await expect(announcement(page)).toHaveText("");
  await slider(page).press("PageDown");
  await expect(announcement(page)).toHaveText((await breakpoint(page).textContent()) ?? "");
  await expect(breakpoint(page)).toHaveText(/^(full|medium|compact)$/);
});

test("on a link to the section the frame stays full until the reader scrolls", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await page.goto("/#responsive");
  await expect(slider(page)).toBeVisible();
  await expect(hint(page)).toHaveText(FOLLOW_HINT);
  // An island above hydrating to a taller box once the link is on: the page scrolls the section back to the top.
  await section(page).evaluate((element) => {
    const taller = document.createElement("div");
    taller.style.height = "120px";
    element.before(taller);
  });
  await fontsLoaded(page);
  await settle(page);
  await expect
    .poll(() => section(page).evaluate((element) => element.getBoundingClientRect().top))
    .toBeLessThanOrEqual(120);
  const full = await fullWidth(page);
  // The page put the section at the top itself, part-way through the scroll link's range.
  expect(await widthNow(page), "the frame does not move for the page's own scrolls").toBe(full);

  await page.mouse.move(WIDE.width / 2, WIDE.height / 2);
  await page.mouse.wheel(0, 10);
  await expect.poll(() => widthNow(page)).toBeLessThan(full);
});

test("the styles pin starts where its block is centred after a section above it grows", async ({
  page,
}) => {
  await page.setViewportSize(WIDE);
  await page.goto("/");
  const block = page.locator("#styles .scrub-block");
  await block.scrollIntoViewIfNeeded();
  await expect(block).toHaveAttribute("data-pinned", "");
  // The pin re-measures itself once the web fonts have loaded.
  await fontsLoaded(page);
  // The frame's island has not hydrated, so nothing in the responsive section re-measures the page.
  await expect(section(page).locator("astro-island[ssr]")).toHaveCount(1);

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.locator("#styles").evaluate((styles) => {
    const taller = document.createElement("div");
    taller.style.height = "300px";
    styles.before(taller);
  });

  /** Where the block's centre sits below the viewport's, once scrolled to `offset` px before the pin's start. */
  const centreOffsetAt = async (offset: number) => {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await block.evaluate((element, before) => {
      const box = element.getBoundingClientRect();
      const centre = box.top + box.height / 2;
      window.scrollBy({ top: centre - (window.innerHeight / 2 + before), behavior: "instant" });
    }, offset);
    await settle(page);
    return block.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return Math.round(box.top + box.height / 2 - window.innerHeight / 2);
    });
  };
  // Just before the pin: the block scrolls freely. A pin still measured before the growth would hold it centred.
  await expect.poll(() => centreOffsetAt(50)).toBe(50);
  // Just past the start: the block holds centred.
  expect(await centreOffsetAt(-50)).toBeCloseTo(0, 0);
  await expect(section(page).locator("astro-island[ssr]")).toHaveCount(1);
});

test("scrolling back up widens the frame again", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await openFollowing(page);
  const full = await fullWidth(page);
  await placeFigure(page, LEAVING);
  await expect(breakpoint(page)).toHaveText("compact");

  await placeFigure(page, MIDWAY);
  await expect.poll(() => widthNow(page)).toBeGreaterThan(await numberOf(page, "aria-valuemin"));
  await placeFigure(page, ARRIVING);
  await expect.poll(() => widthNow(page)).toBe(full);
  await expect(breakpoint(page)).toHaveText("full");
});

test("on a page opened part-way through the section the frame waits for a scroll, then eases in", async ({
  page,
}) => {
  await page.setViewportSize(WIDE);
  // The section is already mid-way when the link loads, as on a reload or a back navigation.
  await openFrame(page);
  await placeFigure(page, MIDWAY);
  const restoredY = await page.evaluate(() => window.scrollY);
  await page.reload();
  await expect(slider(page)).toBeVisible();
  await expect(hint(page)).toHaveText(FOLLOW_HINT);
  // The browser has put the scroll back, a scroll the frame must not take for the reader's.
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(restoredY);
  await fontsLoaded(page);
  await settle(page);
  const full = await fullWidth(page);
  expect(await widthNow(page), "the frame does not move on its own").toBe(full);

  await measureNextWidthTransition(page, 60);
  await page.mouse.move(WIDE.width / 2, WIDE.height / 2);
  await page.mouse.wheel(0, 10);
  await expect.poll(() => widthNow(page)).toBeLessThan(full);
  const target = await widthNow(page);
  // The first step eases with the frame's transition instead of snapping: it starts from the old
  // width and, a fixed 60ms in, is on its way, not there yet. The frame's box is `width + 2` (border).
  const { start, during } = await transitionSamples(page);
  expect(start, "the frame does not jump to the new width").toBe(full + 2);
  expect(during).toBeGreaterThan(target + 2);
  expect(during).toBeLessThan(full + 2);
  await frameAtRest(page);
});

test("content above that changes height does not throw the width off", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await openFollowing(page);
  await placeFigure(page, MIDWAY);
  await expect.poll(() => widthNow(page)).toBeLessThan(await fullWidth(page));
  const midway = await widthNow(page);

  // An island above hydrating to a taller box, after the link measured where the figure is.
  await section(page).evaluate((element) => {
    const taller = document.createElement("div");
    taller.style.height = "60px";
    element.before(taller);
  });
  await placeFigure(page, MIDWAY);
  await expect.poll(() => widthNow(page)).toBe(midway);
});

for (const viewport of [WIDE, { width: 1024, height: 700 }]) {
  test(`at ${viewport.width}x${viewport.height} the section below holds still at every width the scroll gives`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openFollowing(page);
    const nextTop = () =>
      section(page).evaluate(
        (element) =>
          (element.nextElementSibling?.getBoundingClientRect().top ?? 0) + window.scrollY,
      );
    const atFull = await nextTop();
    const seen = new Map<number, number>();
    // The frame's height rises and falls as the chart re-lays out, so every step is checked.
    for (let share = ARRIVING; share >= 0.05; share -= 0.015) {
      await placeFigure(page, share);
      seen.set(await widthNow(page), await nextTop());
    }
    await expect(breakpoint(page)).toHaveText("compact");
    expect(seen.size, "widths the sweep passed through").toBeGreaterThan(20);
    for (const [width, top] of seen) expect(top, `next section's top at ${width}px`).toBe(atFull);
  });
}

test("after a drag on the handle the scroll no longer changes the width", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await openFollowing(page);
  await placeFigure(page, MIDWAY);
  await expect.poll(() => widthNow(page)).toBeLessThan(await fullWidth(page));
  const before = await widthNow(page);
  await frameAtRest(page);

  const box = await slider(page).boundingBox();
  if (!box) throw new Error("The resize handle has no box: it is not rendered visibly.");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => widthNow(page)).toBe(before - 60);
  await expect(hint(page)).toHaveText(HANDLE_HINT);
  await expect(announcement(page)).toHaveText((await breakpoint(page).textContent()) ?? "");

  await expectScrollLeaves(page, before - 60);
});

test("a click on the handle that does not move it leaves the scroll in charge", async ({
  page,
}) => {
  await page.setViewportSize(WIDE);
  await openFollowing(page);
  await placeFigure(page, MIDWAY);
  await expect.poll(() => widthNow(page)).toBeLessThan(await fullWidth(page));
  await frameAtRest(page);

  const box = await slider(page).boundingBox();
  if (!box) throw new Error("The resize handle has no box: it is not rendered visibly.");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // A wobble under the drag threshold, as a click or a vertical swipe makes.
  await page.mouse.move(box.x + box.width / 2 + 2, box.y + box.height / 2 + 30);
  await page.mouse.up();
  await expect(hint(page)).toHaveText(FOLLOW_HINT);

  await placeFigure(page, LEAVING);
  await expect(breakpoint(page)).toHaveText("compact");
  await placeFigure(page, ARRIVING);
  await expect.poll(() => widthNow(page)).toBe(await fullWidth(page));
});

test("after a key press on the handle the scroll no longer changes the width", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await openFollowing(page);
  const full = await fullWidth(page);
  // Focus alone does not take the handle: the scroll still drives the width.
  await slider(page).focus();
  await placeFigure(page, MIDWAY);
  await expect.poll(() => widthNow(page)).toBeLessThan(full);
  await expect(hint(page)).toHaveText(FOLLOW_HINT);

  await placeFigure(page, ARRIVING);
  await expect.poll(() => widthNow(page)).toBe(full);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => widthNow(page)).toBe(full - 20);
  await expect(hint(page)).toHaveText(HANDLE_HINT);

  await expectScrollLeaves(page, full - 20);
});

test("with reduced motion the scroll never changes the width", async ({ browser }) => {
  // A page with motion allowed shows the link loads in this build at all.
  const control = await browser.newPage({ viewport: WIDE });
  await openFollowing(control);
  await control.close();

  const page = await browser.newPage({ viewport: WIDE, reducedMotion: "reduce" });
  await openFrame(page);
  await expect(hint(page)).toHaveText(HANDLE_HINT);
  await expectScrollLeaves(page, await fullWidth(page));
  await expect(breakpoint(page)).toHaveText("full");
  await page.close();
});

test("under 1024px wide the scroll never changes the width, and widening back hands it to the scroll again", async ({
  page,
}) => {
  // Start wide so the link is live, then narrow the window: it lets go and stays off.
  await page.setViewportSize(WIDE);
  await openFollowing(page);
  await placeFigure(page, MIDWAY);
  await expect.poll(() => widthNow(page)).toBeLessThan(await fullWidth(page));

  await page.setViewportSize({ width: 1000, height: 900 });
  await expect(hint(page)).toHaveText(HANDLE_HINT);
  await expect.poll(() => widthNow(page)).toBe(await fullWidth(page));
  await expectScrollLeaves(page, await fullWidth(page));

  await expectFollowsAgainAt(page);
});

test("under 700px tall the scroll never changes the width, and a taller window hands it to the scroll again", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 650 });
  await openFrame(page);
  await motionLoaded(page);
  await expect(hint(page)).toHaveText(HANDLE_HINT);
  await expectScrollLeaves(page, await fullWidth(page));

  // The same page view picks the link up once the window is tall enough, so it was only the height.
  await expectFollowsAgainAt(page);
});

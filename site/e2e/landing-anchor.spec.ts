/**
 * A link straight to a landing section lands on it, although the sections above
 * grow as they hydrate, and the page lets go once the reader scrolls (with or
 * without an input event). A second same-page link, or one followed from the top
 * of the page, is held the same way once the browser's scroll to it ends, while
 * going back to an earlier link keeps the position the browser restores. A
 * reload keeps the reader's own position, and a malformed hash is harmless.
 */
import { expect, type Page } from "@playwright/test";
import { test } from "./test";

const sectionTop = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((section) => Math.round(section.getBoundingClientRect().top));

/**
 * Waits for what the page grows by once a scroll lands: the web fonts, and every
 * island on screen hydrated. Astro's islands are `display: contents`, so each is
 * on screen when one of its child elements is, which is what `client:visible` watches.
 */
async function settledInView(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            [...document.querySelectorAll("astro-island[ssr]")].filter((island) =>
              [...island.children].some((child) => {
                const box = child.getBoundingClientRect();
                return box.bottom > 0 && box.top < window.innerHeight;
              }),
            ).length,
        ),
      { message: "every island on screen hydrates" },
    )
    .toBe(0);
}

/**
 * Resolves once the page's ResizeObservers have seen its current height. An
 * observer made here is delivered after the hash holder's, which the page made
 * first, so by then the holder has put its section back if it still holds one.
 */
const resizeObserversRan = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const observer = new ResizeObserver(() => {
          observer.disconnect();
          resolve();
        });
        observer.observe(document.body);
      }),
  );

// The browser's own scroll to the hash reaches the first few sections; #motion sits below
// sections that grow so much that only the page's hold brings it to the top.
for (const id of ["responsive", "vocabulary", "start", "motion"]) {
  test(`a link to #${id} lands with the section at the top of the window`, async ({ page }) => {
    await page.goto(`/#${id}`);
    // The header's height and the section's scroll margin, and no more.
    await expect.poll(() => sectionTop(page, id), { timeout: 15_000 }).toBeLessThanOrEqual(120);
    // Still there once everything the scroll passed has loaded and grown.
    await settledInView(page);
    await resizeObserversRan(page);
    await expect.poll(() => sectionTop(page, id)).toBeLessThanOrEqual(120);
    expect(await sectionTop(page, id)).toBeGreaterThanOrEqual(0);
  });
}

test("once the reader scrolls, the page no longer pulls them back to the section", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "A wheel is the desktop reader's scroll.");
  await page.goto("/#responsive");
  await expect
    .poll(() => sectionTop(page, "responsive"), { timeout: 15_000 })
    .toBeLessThanOrEqual(120);
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, -2400);
  await expect.poll(() => sectionTop(page, "responsive")).toBeGreaterThan(1500);
  // Islands above hydrate now and change the page's height; the reader stays where they went.
  await settledInView(page);
  await resizeObserversRan(page);
  expect(await sectionTop(page, "responsive")).toBeGreaterThan(1500);
});

/** Lands on `/#id` and waits until the section is at the top of the window. */
async function landOn(page: Page, id: string) {
  await page.goto(`/#${id}`);
  await expect.poll(() => sectionTop(page, id), { timeout: 15_000 }).toBeLessThanOrEqual(120);
}

/** Makes the page taller, as an island hydrating to a bigger box does. */
const growPage = (page: Page) =>
  page.evaluate(() => {
    const filler = document.createElement("div");
    filler.style.height = "240px";
    document.body.append(filler);
  });

test("a scroll with no input event, as a scrollbar drag or a screen reader makes, also lets go", async ({
  page,
}) => {
  await landOn(page, "responsive");
  await page.evaluate(() => window.scrollBy({ top: -2400, behavior: "instant" }));
  await expect.poll(() => sectionTop(page, "responsive")).toBeGreaterThan(1500);
  // A height change after that scroll would have put the section back at the top.
  await growPage(page);
  await resizeObserversRan(page);
  expect(await sectionTop(page, "responsive")).toBeGreaterThan(1500);
});

/** Where a linked section sits on arrival: below the header, within its scroll margin. */
async function expectInArrivalBand(page: Page, id: string) {
  await expect(async () => {
    const top = await sectionTop(page, id);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top).toBeLessThanOrEqual(120);
  }).toPass({ timeout: 5_000 });
}

/**
 * Waits until the scroll has stopped for a few frames, so the browser's own
 * scroll to a link (smooth unless the reader prefers reduced motion) is over.
 */
const scrollStill = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = window.scrollY;
        let stillFrames = 0;
        const check = () => {
          stillFrames = window.scrollY === last ? stillFrames + 1 : 0;
          last = window.scrollY;
          if (stillFrames >= 5) resolve();
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      }),
  );

/**
 * Turns off the browser's scroll anchoring. Hydration replaces the nodes it
 * would anchor to, so on the real page it often cannot hold a section steady;
 * with it off, only the page's hold can. Chromium keeps anchoring the viewport
 * unless `<body>` opts out as well as `<html>`.
 */
const withoutScrollAnchoring = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.style.overflowAnchor = "none";
    document.body.style.overflowAnchor = "none";
  });

/** Grows the page by 600px just above section `id`, as an island above it hydrating to a bigger box does. */
const growAbove = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((section) => {
    const filler = document.createElement("div");
    filler.style.height = "600px";
    section.before(filler);
  });

/**
 * Lands on `from`, then follows a same-page link to `to` and waits until it has
 * arrived and the scroll has stopped. The link is one the reader follows from
 * the address bar or assistive technology: no input event.
 */
async function followSecondLink(page: Page, from: string, to: string) {
  await landOn(page, from);
  await scrollStill(page);
  await page.goto(`/#${to}`);
  await expectInArrivalBand(page, to);
  await scrollStill(page);
}

// The reported drift: islands near #motion still hydrate after the reader moves on to #vocabulary.
test("a second link holds its section in place while content above it grows", async ({ page }) => {
  await followSecondLink(page, "motion", "vocabulary");
  await withoutScrollAnchoring(page);
  await growAbove(page, "vocabulary");
  await resizeObserversRan(page);
  await expectInArrivalBand(page, "vocabulary");
  // The first link's section is no longer held: it stays far above the window.
  const viewport = await page.evaluate(() => window.innerHeight);
  expect(await sectionTop(page, "motion")).toBeLessThan(-viewport);
});

test("a second link's smooth scroll runs its course before the page holds the section", async ({
  page,
}) => {
  // #vocabulary's wall scrolls to itself instantly; the browser scrolls smoothly up to #motion.
  await landOn(page, "vocabulary");
  await scrollStill(page);
  const travel = await page.evaluateHandle(() => {
    const start = window.scrollY;
    const positions: number[] = [];
    window.addEventListener("scroll", () => positions.push(window.scrollY));
    return { start, positions };
  });
  await page.goto("/#motion");
  await expectInArrivalBand(page, "motion");
  await scrollStill(page);
  // A smooth scroll passes through the middle of the journey. An instant jump
  // can still fire several scroll events as the page finishes hydrating.
  const { start, positions } = await travel.jsonValue();
  const end = await page.evaluate(() => window.scrollY);
  const progress = positions.map((position) => (position - start) / (end - start));
  expect(progress.filter((fraction) => fraction > 0.25 && fraction < 0.75)).not.toEqual([]);
  await withoutScrollAnchoring(page);
  await growAbove(page, "motion");
  await resizeObserversRan(page);
  await expectInArrivalBand(page, "motion");
});

test("after a second link, the reader's own scroll ends that section's hold", async ({ page }) => {
  await followSecondLink(page, "motion", "vocabulary");
  await withoutScrollAnchoring(page);
  // A scrollbar drag or a screen reader moves the scroll with no input event.
  await page.evaluate(() => window.scrollBy({ top: -1500, behavior: "instant" }));
  await expect.poll(() => sectionTop(page, "vocabulary")).toBeGreaterThan(1200);
  await growAbove(page, "vocabulary");
  await resizeObserversRan(page);
  // A hold that still ran would put #vocabulary back at the top; growth above only pushes it further down.
  expect(await sectionTop(page, "vocabulary")).toBeGreaterThan(1200);
});

test("a link followed from the top of the page holds its section while content above grows", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "See the chart types" }).click();
  await expectInArrivalBand(page, "vocabulary");
  await scrollStill(page);
  await withoutScrollAnchoring(page);
  await growAbove(page, "vocabulary");
  await resizeObserversRan(page);
  await expectInArrivalBand(page, "vocabulary");
});

test("going back to an earlier link's entry is not held as a new link", async ({ page }) => {
  await followSecondLink(page, "motion", "vocabulary");
  await page.goBack();
  await expect(page).toHaveURL(/#motion$/);
  // Where the browser puts the scroll on the way back is its own (the section, or the offset it
  // restores); the page only must not take it over.
  await scrollStill(page);
  await withoutScrollAnchoring(page);
  const before = await sectionTop(page, "motion");
  await growAbove(page, "motion");
  await resizeObserversRan(page);
  // Nothing pulls #motion back up: the 600px grown above it pushes it down the window.
  expect((await sectionTop(page, "motion")) - before).toBeGreaterThan(500);
});

test("a reload keeps the reader where they had scrolled, not on the linked section", async ({
  page,
}) => {
  // With motion on, the page's smooth scrolling makes the browser restore by animating, and a
  // layout shift during hydration can stop that animation part-way, whatever the hash holder does.
  // Reduced motion restores in one jump, so this checks only that the holder leaves it alone.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await landOn(page, "publish");
  await page.locator("#motion").evaluate((section) => {
    section.scrollIntoView({ block: "start", behavior: "instant" });
  });
  await settledInView(page);
  const before = await sectionTop(page, "motion");

  await page.reload();
  // The browser has restored the offset once the linked section is off the top of the window.
  await expect.poll(() => sectionTop(page, "publish")).toBeLessThan(-500);
  await settledInView(page);
  await growPage(page);
  await resizeObserversRan(page);
  // The browser restores the offset. Islands above hydrate to different heights on the reload,
  // which can leave #motion some hundreds of px off; a holder that took over would put it
  // thousands of px below, with #publish back at the top.
  expect(Math.abs((await sectionTop(page, "motion")) - before)).toBeLessThan(1200);
  expect(await sectionTop(page, "publish")).toBeLessThan(-500);
});

test("a hash that is not valid percent-encoding loads the page without a script error", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // The landing script runs before the load event that goto waits for.
  await page.goto("/#%E0%A4");
  await growPage(page);
  await resizeObserversRan(page);
  expect(errors).toEqual([]);
  // The hash names no section, so nothing moved the page.
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

/**
 * A link straight to a landing section lands on it, although the sections above
 * grow as they hydrate, and the page lets go once the reader scrolls (with or
 * without an input event) or follows a second link. A reload keeps the reader's
 * own position, and a malformed hash is harmless.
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

test("a second link moves to its section, and the first section no longer holds the page", async ({
  page,
}) => {
  await landOn(page, "motion");
  // A same-page link the reader follows from the address bar or assistive technology: no input event.
  await page.goto("/#vocabulary");
  await expect.poll(() => sectionTop(page, "vocabulary")).toBeLessThanOrEqual(120);
  // A height change after the second link would put #motion back at the top if it still held.
  await settledInView(page);
  await growPage(page);
  await resizeObserversRan(page);
  // Islands near #motion still hydrating can shift #vocabulary by a few hundred px, but it stays
  // on screen, with #motion sections above it.
  const viewport = await page.evaluate(() => window.innerHeight);
  const { top, bottom } = await page
    .locator("#vocabulary")
    .evaluate((section) => section.getBoundingClientRect().toJSON());
  expect(top).toBeLessThan(viewport);
  expect(bottom).toBeGreaterThan(0);
  expect(await sectionTop(page, "motion")).toBeLessThan(-viewport);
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

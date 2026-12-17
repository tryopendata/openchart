/**
 * Shared steps for the landing page's browser specs: console error collection,
 * frame and scroll waits, and waiting for a section's islands to hydrate.
 */
import { expect, type Locator, type Page } from "@playwright/test";

export function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

/** Resolves after the browser has painted twice, so scroll-driven work has run. */
export async function settle(page: Page) {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

/**
 * Scrolls to `y` and waits until the page is there. The scroll is instant,
 * since the page scrolls smoothly when motion is allowed. A ScrollTrigger
 * refresh (the scrub runs one when web fonts load) restores the scroll
 * position it saw, which can undo a scroll made while it runs, so the scroll
 * is repeated until it holds.
 */
export async function scrollTo(page: Page, y: number) {
  await expect
    .poll(
      async () => {
        await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
        await settle(page);
        // Off by the clamp at the page's end, scrollY can never reach `y` itself.
        return page.evaluate((top) => {
          const end = document.documentElement.scrollHeight - window.innerHeight;
          return Math.abs(window.scrollY - Math.max(0, Math.min(top, end))) < 1;
        }, y);
      },
      { message: `scroll reaches ${Math.round(y)}`, intervals: [0] },
    )
    .toBe(true);
}

/** Scrolls from top to bottom a step at a time, so every lazy island hydrates, then waits for them. */
export async function scrollThrough(page: Page) {
  for (let step = 0; step < 400; step += 1) {
    const { y, end, height } = await page.evaluate(() => ({
      y: window.scrollY,
      end: document.documentElement.scrollHeight - window.innerHeight,
      height: window.innerHeight,
    }));
    if (y >= end - 1) break;
    await scrollTo(page, y + height * 0.6);
  }
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
}

/** Brings a section into view and waits until its islands (it must have one) have hydrated. */
export async function hydrated(section: Locator) {
  await section.scrollIntoViewIfNeeded();
  await expect(section.locator("astro-island").first()).toBeAttached();
  await expect(section.locator("astro-island[ssr]")).toHaveCount(0);
  return section;
}

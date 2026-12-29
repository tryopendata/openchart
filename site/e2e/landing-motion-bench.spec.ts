/** The motion section's payroll bench: Next month, the spec excerpt and the animation choice. */
import { expect, type Page } from "@playwright/test";
import { hydrated } from "./landing.test-support";
import { test } from "./test";

test.describe("motion bench", () => {
  const section = (page: Page) => page.locator("#motion");
  const nextButton = (page: Page) =>
    section(page).getByRole("button", { name: /^(Next month|Back to June)$/ });
  const months = (page: Page) => section(page).locator("[data-motion-months]");
  const excerpt = (page: Page) => section(page).locator("[data-motion-excerpt]");
  /** The live chart's marks: the count follows the number of months shown. */
  const markCount = (page: Page) =>
    section(page).locator('.motion-chart svg:not(.demo-static) [class*="oc-mark"]').count();

  test("the payroll chart keeps its space while the live chart replaces the still", async ({
    page,
  }) => {
    await page.goto("/");
    const bench = section(page).locator(".motion-bench-layout");
    // The live root can spend a frame empty before it draws. Check the swap
    // itself as well as the final height so a collapse and rebound cannot hide.
    const heights = await bench.evaluateHandle((element) => {
      const height = () => element.querySelector(".motion-chart")?.clientHeight ?? 0;
      const initial = height();
      const seen = new Set([initial]);
      const observer = new MutationObserver(() => seen.add(height()));
      observer.observe(element, { childList: true, subtree: true });
      return () => {
        observer.disconnect();
        seen.add(height());
        return { initial, seen: [...seen] };
      };
    });
    await bench.scrollIntoViewIfNeeded();
    const live = bench.locator(".motion-chart svg:not(.demo-static)").first();
    await expect(live).toBeVisible();
    const { initial, seen } = await heights.evaluate((read) => read());
    expect(initial).toBeGreaterThan(0);
    expect(seen).toEqual([initial]);
    expect(await live.evaluate((svg) => svg.getBoundingClientRect().height)).toBeLessThanOrEqual(
      initial,
    );
  });

  async function stepThroughTheYear(page: Page) {
    await hydrated(section(page));
    await expect(
      section(page).locator(".motion-chart svg:not(.demo-static)").first(),
    ).toBeVisible();
    const opening = await markCount(page);
    // The spec is the second story: collapsed until the reader opens it.
    await expect(excerpt(page)).toBeHidden();
    await section(page).getByText("View the spec").click();
    await expect(excerpt(page)).toBeVisible();
    await nextButton(page).click();
    await expect(months(page)).toHaveText("Showing January to July");
    await expect(excerpt(page)).toContainText('"data": [ … 7 rows ]');
    await expect.poll(() => markCount(page)).toBeGreaterThan(opening);
    for (let press = 0; press < 5; press += 1) await nextButton(page).click();
    await expect(months(page)).toHaveText("Showing January to December");
    await expect(nextButton(page)).toHaveText("Back to June");
    await nextButton(page).click();
    await expect(months(page)).toHaveText("Showing January to June");
    await expect(excerpt(page)).toContainText('"data": [ … 6 rows ]');
    await expect.poll(() => markCount(page)).toBe(opening);
  }

  test("Next month runs to December and back, and choosing off rewrites the animation field", async ({
    page,
  }) => {
    await page.goto("/");
    await stepThroughTheYear(page);

    const replay = section(page).getByRole("button", { name: "Replay entrance" });
    await expect(replay).toBeEnabled();
    await section(page).getByRole("radio", { name: "off" }).check();
    await expect(excerpt(page)).toContainText('"animation": false');
    await expect(excerpt(page).locator("[data-changed]")).toHaveText(/"animation": false/);
    await expect(replay).toBeDisabled();
    await expect(section(page).getByText("Replay is off while animation is false.")).toBeVisible();
  });

  test("with reduced motion the controls still change the chart, and replay says why it is off", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await stepThroughTheYear(page);
    await expect(section(page).getByRole("button", { name: "Replay entrance" })).toBeDisabled();
    await expect(
      section(page).getByText("Replay is off: your system asks for reduced motion."),
    ).toBeVisible();
  });
});

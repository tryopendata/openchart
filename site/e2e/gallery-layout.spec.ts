/** The examples wall reserves enough room for US geography and Japan's age bands. */
import { JAPAN_AGE_GROUPS } from "@datasets/japan-population";
import { expect, type Page } from "@playwright/test";
import { test } from "./test";

async function liveStage(page: Page, slug: string) {
  const stage = page
    .locator("[data-gallery-tile]")
    .filter({ has: page.locator(`a[href="/examples/${slug}/"]`) })
    .locator("[data-demo-stage]");
  const height = await stage.evaluate((el) => el.getBoundingClientRect().height);
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toHaveAttribute("data-demo-live", "");
  await page.evaluate(() => document.fonts.ready);
  expect(await stage.evaluate((el) => el.getBoundingClientRect().height)).toBeCloseTo(height);
  return stage;
}

test.use({ reducedMotion: "reduce" });

for (const slug of ["congressional-district-income", "county-presidential-margin-2024"]) {
  test(`${slug} fills the tile below its legend on the full and filtered wall`, async ({
    page,
  }) => {
    await page.goto("/examples/");
    for (const filter of ["all", "maps"]) {
      if (filter === "maps") await page.getByRole("button", { name: /^Maps \d/ }).click();
      const stage = await liveStage(page, slug);
      const { box, map, legend } = await stage.evaluate((el) => {
        const bounds = (node: Element | null) => {
          if (!node) throw new Error("Expected a map and its legend");
          const { top, bottom, left, right, width } = node.getBoundingClientRect();
          return { top, bottom, left, right, width };
        };
        return {
          box: bounds(el),
          map: bounds(el.querySelector(".oc-map-features")),
          legend: bounds(el.querySelector(".oc-legend")),
        };
      });
      expect.soft(map.width / box.width, filter).toBeGreaterThan(0.8);
      expect(legend.width).toBeGreaterThan(0);
      expect(legend.top).toBeGreaterThanOrEqual(box.top);
      expect(legend.bottom).toBeLessThanOrEqual(map.top);
      expect(map.bottom).toBeLessThanOrEqual(box.bottom);
      expect(Math.min(map.left, legend.left)).toBeGreaterThanOrEqual(box.left);
      expect(Math.max(map.right, legend.right)).toBeLessThanOrEqual(box.right);
    }
  });
}

test("all of Japan's age labels stay separated through playback on the full and filtered wall", async ({
  page,
}) => {
  await page.goto("/examples/");
  for (const filter of ["all", "comparison"]) {
    if (filter === "comparison") await page.getByRole("button", { name: /^Comparison \d/ }).click();
    const stage = await liveStage(page, "japan-population-pyramid");
    // The tile-wide link makes the chart inert. Seek through the same input as the entry page.
    const frames = await stage.evaluate((el) => {
      const slider = el.querySelector<HTMLInputElement>('input[type="range"]');
      if (!slider) throw new Error("Missing pyramid playback");
      return Array.from({ length: 31 }, (_, i) => {
        slider.value = String(i);
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        const ages = [...el.querySelectorAll("svg text")]
          .filter((el) => /^\d+(-\d+|\+)$/.test(el.textContent ?? ""))
          .map((el) => ({ age: el.textContent, box: el.getBoundingClientRect() }))
          .sort((a, b) => a.box.top - b.box.top);
        const gaps = ages
          .slice(1)
          .map(({ box }, index) => box.top - (ages[index]?.box.bottom ?? 0));
        return {
          year: slider.getAttribute("aria-valuetext"),
          ages: ages.map(({ age }) => age),
          gap: Math.min(...gaps),
        };
      });
    });
    for (const [i, frame] of frames.entries()) {
      expect(frame.year).toBe(String(1950 + 5 * i));
      expect(frame.ages).toEqual([...JAPAN_AGE_GROUPS].reverse());
    }
    expect.soft(Math.min(...frames.map(({ gap }) => gap)), filter).toBeGreaterThan(0);
  }
});

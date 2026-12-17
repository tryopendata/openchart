/**
 * The house-style section's preset scrub: the scroll moves the pinned block
 * through the four presets and lets go, and only a press is announced.
 */
import { expect } from "@playwright/test";
import { hydrated, scrollTo, settle } from "./landing.test-support";
import { test } from "./test";

const PRESETS = ["essay", "wire", "broadsheet", "terminal"] as const;

/**
 * The longest stretch of scroll, in px, over which an element stayed within 2px
 * of the same place on screen: how long a pin held it.
 */
function longestHold(samples: { scroll: number; nameAt: number }[]): number {
  let longest = 0;
  let start = 0;
  for (let index = 1; index < samples.length; index += 1) {
    const first = samples[start];
    const current = samples[index];
    if (!first || !current) continue;
    if (Math.abs(current.nameAt - first.nameAt) >= 2) start = index;
    else longest = Math.max(longest, current.scroll - first.scroll);
  }
  return longest;
}

test("the preset scrub moves through essay, wire, broadsheet and terminal, then lets go", async ({
  page,
  isMobile,
}) => {
  // Four presets, each scrolled to and waited on: about 23s locally, past the default 30s on CI runners.
  test.slow();
  await page.goto("/");
  const section = await hydrated(page.locator("#styles"));
  const name = section.locator("[data-preset-name]");
  const presetShown = async () => {
    const text = ((await name.textContent()) ?? "").toLowerCase();
    return PRESETS.find((preset) => text.includes(preset)) ?? "";
  };

  if (isMobile) {
    // Under 900px wide there is no pin: the presets are buttons.
    for (const preset of PRESETS) {
      await section.getByRole("button", { name: new RegExp(`^${preset}$`, "i") }).click();
      await expect.poll(presetShown).toBe(preset);
    }
    await expect(page.locator(".pin-spacer")).toHaveCount(0);
    return;
  }

  const { top, height } = await page.evaluate(() => ({
    top: (document.getElementById("styles")?.getBoundingClientRect().top ?? 0) + window.scrollY,
    height: window.innerHeight,
  }));
  // The pin and the stop both follow the scroll a little later than the scroll
  // itself: ScrollTrigger pins from its own scroll handler, and the stop and
  // progress rule trail by the scrub's 0.3s catch-up, longer on a busy runner.
  // Read them only once a frame passes with none of them changing.
  const fill = section.locator(".scrub-axis-fill");
  const snapshot = async () => ({
    nameAt: (await name.boundingBox())?.y ?? Number.NaN,
    preset: await presetShown(),
    fill: await fill.evaluate((el) => getComputedStyle(el).transform),
  });
  const settledScrub = async () => {
    let last = await snapshot();
    await expect
      .poll(
        async () => {
          await settle(page);
          const next = await snapshot();
          const still =
            Math.abs(next.nameAt - last.nameAt) < 0.5 &&
            next.preset === last.preset &&
            next.fill === last.fill;
          last = next;
          return still;
        },
        { message: "preset scrub settles after the scroll", intervals: [0] },
      )
      .toBe(true);
    return last;
  };
  const nameY = async () => (await settledScrub()).nameAt;

  const seen: string[] = [];
  const samples: { scroll: number; nameAt: number }[] = [];
  for (let y = top - height; y <= top + 4 * height; y += height / 10) {
    await scrollTo(page, y);
    const { preset, nameAt } = await settledScrub();
    if (preset && seen.at(-1) !== preset) seen.push(preset);
    samples.push({ scroll: y, nameAt });
  }
  expect(seen).toEqual([...PRESETS]);
  // The pin holds while the name stays put on screen: two viewport heights
  // (PIN_VIEWPORTS), give or take the one-tenth-viewport sampling step.
  expect(longestHold(samples) / height, "viewports pinned").toBeGreaterThanOrEqual(1.85);
  expect(longestHold(samples) / height, "viewports pinned").toBeLessThanOrEqual(2.05);
  // The same distance is reserved below the block in CSS, so nothing moves when the pin starts.
  const reserved = await section
    .locator(".scrub")
    .evaluate((scrub) => Number.parseFloat(getComputedStyle(scrub).paddingBottom) / innerHeight);
  expect(reserved, "viewports reserved").toBeCloseTo(2, 2);

  await scrollTo(page, top + height * 0.5);
  const pinnedAt = await nameY();
  await scrollTo(page, top + height * 0.75);
  expect(Math.abs((await nameY()) - pinnedAt), "pinned while scrubbing").toBeLessThan(2);

  await scrollTo(page, top + height * 4);
  const releasedAt = await nameY();
  await scrollTo(page, top + height * 4.25);
  expect(releasedAt - (await nameY()), "scrolls away after the last preset").toBeGreaterThan(
    height * 0.2,
  );
});

test("the pinned preset scrub announces a style the reader presses, never one the scroll reaches", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The pin, where the scroll picks the stop, runs only on a desktop viewport.");
  await page.goto("/");
  const section = await hydrated(page.locator("#styles"));
  const name = section.locator("[data-preset-name]");
  const announcement = section.locator('[aria-live="polite"]');
  const { top, height } = await page.evaluate(() => ({
    top: (document.getElementById("styles")?.getBoundingClientRect().top ?? 0) + window.scrollY,
    height: window.innerHeight,
  }));

  const reached = new Set<string>();
  for (let y = top - height; y <= top + 3 * height; y += height / 10) {
    await scrollTo(page, y);
    reached.add(((await name.textContent()) ?? "").trim());
    await expect(announcement, `silent at scroll ${Math.round(y)}`).toHaveText("");
  }
  expect(reached.size, "the scroll moved through the stops").toBeGreaterThan(1);

  await scrollTo(page, top + height * 0.5);
  await section.getByRole("button", { name: "Broadsheet", exact: true }).click();
  await expect(announcement).toHaveText("House style: Broadsheet");
  await expect(name).toHaveText("Broadsheet");
});

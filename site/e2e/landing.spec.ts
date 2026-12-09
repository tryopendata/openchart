/**
 * Browser tests for the landing page, run on the desktop and mobile projects.
 * They find things by role and name, and by the `data-*` hooks each section
 * stub's contract comment defines (src/components/landing/). Timers that drive
 * the hero and the agent session run on Playwright's clock, so no test sleeps.
 */
import { validateSpec } from "@opendata-ai/openchart-engine";
import { expect, type Locator, type Page } from "@playwright/test";
import { LIVE_UNAVAILABLE_TEXT, NO_SCRIPT_TEXT } from "../src/components/shared/StillNote";
import { agentSession } from "../src/landing/agents";
import { LANDING_SECTION_IDS } from "../src/landing/copy";
import { pageViolations } from "./axe";
import { sidewaysOverflow } from "./layout";
import { test } from "./test";

const BAR = "/docs/comparison/bar/";
const PRESETS = ["essay", "wire", "broadsheet", "terminal"] as const;
const COMPACT_BELOW_PX = 400;

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

/** Resolves after the browser has painted twice, so scroll-driven work has run. */
async function settle(page: Page) {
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
async function scrollTo(page: Page, y: number) {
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
async function scrollThrough(page: Page) {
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
async function hydrated(section: Locator) {
  await section.scrollIntoViewIfNeeded();
  await expect(section.locator("astro-island").first()).toBeAttached();
  await expect(section.locator("astro-island[ssr]")).toHaveCount(0);
  return section;
}

for (const scheme of ["light", "dark"] as const) {
  test(`the landing page in ${scheme} passes axe after a full scroll, with no console errors`, async ({
    page,
  }) => {
    // Scrolling the whole page a step at a time runs 23-26s on a phone viewport
    // locally and past 30s on CI, so it gets the slow budget.
    test.slow();
    const errors = collectErrors(page);
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${scheme}\\b`));
    await scrollThrough(page);
    // The playback is still running after the scroll; axe names nodes by their
    // attributes, so a bubble that moves between the scan and the lookup is never found.
    const pause = page.locator("#motion [data-playback-figure]").getByRole("button", {
      name: "Pause",
    });
    // Clicked in the page, so the scroll position the scan runs at does not move.
    if ((await pause.count()) > 0) await pause.evaluate((button: HTMLElement) => button.click());
    expect(await pageViolations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test.describe("hero desk", () => {
  const desk = (page: Page) => page.locator("#desk");
  const formTabs = (page: Page) => desk(page).getByRole("tablist", { name: "Editorial forms" });
  const formTab = (page: Page, name: string) =>
    formTabs(page).getByRole("tab", { name, exact: true });
  const spotlightGroup = (page: Page) =>
    desk(page).getByRole("group", { name: "Spotlight a fuel" });
  const spotlightButton = (page: Page, name: string) =>
    spotlightGroup(page).getByRole("button", { name, exact: true });
  const stage = (page: Page) => desk(page).locator("[data-hero-chart]");
  const pane = (page: Page) => desk(page).locator("[data-hero-spec]");

  const FORMS = [
    { label: "Line", kind: "line" },
    { label: "Small multiples", kind: "facets" },
    { label: "Stacked area", kind: "area" },
    { label: "Data table", kind: "table" },
  ] as const;

  async function openSpec(page: Page) {
    const details = desk(page).locator("details.hero-spec-details");
    const isOpen = await details.evaluate((element) => (element as HTMLDetailsElement).open);
    if (!isOpen) await details.locator("> summary").click();
    await expect(pane(page)).toBeVisible();
  }

  async function expectLiveStage(page: Page, kind: (typeof FORMS)[number]["kind"]) {
    await expect(stage(page)).toHaveAttribute("data-hero-kind", kind);
    if (kind === "table") {
      await expect(
        stage(page).locator('table, [role="grid"], .oc-table-root').first(),
      ).toBeVisible();
    } else {
      await expect(
        stage(page).locator(".hero-chart-live svg:not(.demo-static)").first(),
      ).toBeVisible();
    }
  }

  test("opens on Line + Coal, changes once after the entrance, and never advances again", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.clock.install();
    await page.goto("/");
    await hydrated(desk(page));
    await expect(formTabs(page)).toBeVisible();
    await expect(formTab(page, "Line")).toHaveAttribute("aria-selected", "true");
    await expect(spotlightButton(page, "Coal")).toHaveAttribute("aria-pressed", "true");
    await expect(desk(page).getByRole("button", { name: "Pause demo", exact: true })).toBeVisible();
    const figureBox = await desk(page).locator(".hero-figure").boundingBox();
    await desk(page).evaluate((root) => {
      root.dataset.demoClicks = "0";
      root.addEventListener("click", (event) => {
        if (
          !event.isTrusted &&
          event.target instanceof Element &&
          event.target.textContent === "Gas"
        ) {
          root.dataset.demoClicks = String(Number(root.dataset.demoClicks) + 1);
        }
      });
    });
    await page.clock.runFor(5_000);
    await expect(spotlightButton(page, "Gas")).toHaveAttribute("aria-pressed", "true");
    await expect(
      desk(page).getByRole("button", { name: "Replay demo", exact: true }),
    ).toBeVisible();
    await expect(desk(page).locator("[data-hero-chart]")).toContainText("Natural gas climbed");
    await expect(desk(page).locator(".hero-spec-excerpt [data-spec-added]")).toHaveText([
      '"encoding": { …, "color": { …, "highlight": [ "Gas" ] } }',
    ]);
    await expect(desk(page)).toHaveAttribute("data-demo-clicks", "1");
    expect(await desk(page).locator(".hero-figure").boundingBox()).toEqual(figureBox);

    await page.clock.runFor(10_000);
    await expect(formTab(page, "Line")).toHaveAttribute("aria-selected", "true");
    await expect(spotlightButton(page, "Gas")).toHaveAttribute("aria-pressed", "true");
    await expect(desk(page)).toHaveAttribute("data-demo-clicks", "1");
  });

  for (const control of ["form", "fuel", "spec"] as const) {
    test(`a ${control} control click before the change cancels playback for good`, async ({
      page,
    }) => {
      await page.clock.install();
      await page.goto("/");
      await hydrated(desk(page));
      await expect(formTabs(page)).toBeVisible();
      if (control === "form") await formTab(page, "Line").click();
      else if (control === "fuel") await spotlightButton(page, "Coal").click();
      else await desk(page).locator(".hero-spec-summary").click();
      await page.clock.runFor(10_000);
      await expect(formTab(page, "Line")).toHaveAttribute("aria-selected", "true");
      await expect(spotlightButton(page, "Coal")).toHaveAttribute("aria-pressed", "true");
      await expect(
        desk(page).getByRole("button", { name: "Replay demo", exact: true }),
      ).toBeVisible();
      await spotlightButton(page, "Wind").click();
      await expect(spotlightButton(page, "Wind")).toHaveAttribute("aria-pressed", "true");
    });
  }

  test("Pause holds the change, Play continues it, and Replay resets to Coal", async ({ page }) => {
    await page.clock.install();
    await page.goto("/");
    await hydrated(desk(page));
    await desk(page).getByRole("button", { name: "Pause demo", exact: true }).click();
    await page.clock.runFor(10_000);
    await expect(spotlightButton(page, "Coal")).toHaveAttribute("aria-pressed", "true");
    await desk(page).getByRole("button", { name: "Play demo", exact: true }).click();
    await page.clock.runFor(5_000);
    await expect(spotlightButton(page, "Gas")).toHaveAttribute("aria-pressed", "true");
    await desk(page).getByRole("button", { name: "Replay demo", exact: true }).click();
    await expect(spotlightButton(page, "Coal")).toHaveAttribute("aria-pressed", "true");
    await page.clock.runFor(5_000);
    await expect(formTab(page, "Line")).toHaveAttribute("aria-selected", "true");
    await expect(spotlightButton(page, "Gas")).toHaveAttribute("aria-pressed", "true");
    await expect(
      desk(page).getByRole("button", { name: "Replay demo", exact: true }),
    ).toBeVisible();
  });

  test("switches all four editorial forms and updates the visualization and spec", async ({
    page,
  }) => {
    await page.goto("/");
    await hydrated(desk(page));
    await expect(formTabs(page)).toBeVisible();
    await openSpec(page);

    for (const { label, kind } of [
      { label: "Small multiples", kind: "facets" },
      { label: "Stacked area", kind: "area" },
      { label: "Data table", kind: "table" },
      { label: "Line", kind: "line" },
    ] as const) {
      await formTab(page, label).click();
      await expect(formTab(page, label)).toHaveAttribute("aria-selected", "true");
      await expectLiveStage(page, kind);
      await expect(pane(page).locator("[data-spec-added]").first()).toBeVisible();
      await expect(spotlightButton(page, "Coal")).toHaveAttribute("aria-pressed", "true");
    }
    // Keyboard navigation on the WAI-ARIA tablist moves both selection and focus.
    const lineTab = formTab(page, "Line");
    await lineTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(formTab(page, "Small multiples")).toBeFocused();
    await expect(formTab(page, "Small multiples")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(formTab(page, "Data table")).toBeFocused();
    await expect(formTab(page, "Data table")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Home");
    await expect(lineTab).toBeFocused();
    await expect(lineTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("End");
    await expect(formTab(page, "Data table")).toBeFocused();
    await expect(formTab(page, "Data table")).toHaveAttribute("aria-selected", "true");
  });

  test("spotlights fuels across forms, toggles from table rows, and keeps Line + All spec visible on mobile", async ({
    page,
  }) => {
    await page.goto("/");
    await hydrated(desk(page));
    await expect(formTabs(page)).toBeVisible();

    await spotlightButton(page, "Gas").click();
    await expect(spotlightButton(page, "Gas")).toHaveAttribute("aria-pressed", "true");
    await openSpec(page);
    await expect(pane(page)).toContainText('"Gas"');

    await formTab(page, "Data table").click();
    await expectLiveStage(page, "table");
    await expect(spotlightButton(page, "Gas")).toHaveAttribute("aria-pressed", "true");

    await stage(page).locator("tbody tr", { hasText: "Gas" }).first().locator("td").first().click();
    await expect(spotlightButton(page, "All")).toHaveAttribute("aria-pressed", "true");

    await stage(page)
      .locator("tbody tr", { hasText: "Solar" })
      .first()
      .locator("td")
      .first()
      .click();
    await expect(spotlightButton(page, "Solar")).toHaveAttribute("aria-pressed", "true");

    await formTab(page, "Line").click();
    await expectLiveStage(page, "line");
    await spotlightButton(page, "All").click();
    await expect(spotlightButton(page, "All")).toHaveAttribute("aria-pressed", "true");

    await page.setViewportSize({ width: 390, height: 844 });
    await openSpec(page);
    await expect(
      pane(page).locator(".hero-spec-line", { hasText: '"mark"' }).first(),
    ).toBeVisible();
    const visibleSpec = ((await pane(page).textContent()) ?? "").trim();
    expect(visibleSpec.length).toBeGreaterThan(0);
    expect(visibleSpec).toContain("mark");
  });

  test("all four hero forms pass axe with zero horizontal overflow in light and dark mode", async ({
    page,
    isMobile,
  }) => {
    test.slow();
    if (isMobile) await page.setViewportSize({ width: 390, height: 844 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/");
      await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${scheme}\\b`));
      await hydrated(desk(page));
      await expect(formTabs(page)).toBeVisible();

      for (const { label, kind } of FORMS) {
        await formTab(page, label).click();
        await expect(formTab(page, label)).toHaveAttribute("aria-selected", "true");
        await expectLiveStage(page, kind);
        await settle(page);
        // Wait for running chart or table entrance animations to finish so axe measures settled colors.
        await desk(page)
          .locator("[data-hero-chart]")
          .evaluate((host) =>
            Promise.all(
              host
                .getAnimations({ subtree: true })
                .filter((animation) => animation.playState === "running")
                .map((animation) => animation.finished.catch(() => undefined)),
            ),
          );
        expect(await pageViolations(page), `${scheme} / ${label}`).toEqual([]);
        const { scroll, past } = await sidewaysOverflow(page);
        expect(scroll, `${scheme} / ${label} scroll`).toBeLessThanOrEqual(0);
        expect(past, `${scheme} / ${label} past`).toBeLessThanOrEqual(0);
      }
    }
  });
});

test.describe("with reduced motion", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("the hero stays on Line + Coal and never advances", async ({ page }) => {
    await page.clock.install();
    await page.goto("/");
    const desk = await hydrated(page.locator("#desk"));
    const lineTab = desk
      .getByRole("tablist", { name: "Editorial forms" })
      .getByRole("tab", { name: "Line", exact: true });
    const coalButton = desk
      .getByRole("group", { name: "Spotlight a fuel" })
      .getByRole("button", { name: "Coal", exact: true });
    await expect(lineTab).toHaveAttribute("aria-selected", "true");
    await expect(coalButton).toHaveAttribute("aria-pressed", "true");
    await page.clock.runFor(10_000);
    await expect(lineTab).toHaveAttribute("aria-selected", "true");
    await expect(coalButton).toHaveAttribute("aria-pressed", "true");
  });

  test("no section is pinned and the page is as tall as its sections", async ({ page }) => {
    await page.goto("/");
    await scrollThrough(page);
    await expect(page.locator(".pin-spacer")).toHaveCount(0);
    const layout = await page.evaluate(() => {
      const main = document.querySelector("main");
      const sections = [...document.querySelectorAll<HTMLElement>("[data-landing-section]")];
      return {
        count: sections.length,
        direct: sections.every((section) => section.parentElement === main),
        sum: sections.reduce((total, section) => total + section.getBoundingClientRect().height, 0),
        main: main?.getBoundingClientRect().height ?? 0,
        fixed: [...(main?.querySelectorAll("*") ?? [])].filter(
          (element) => getComputedStyle(element).position === "fixed",
        ).length,
      };
    });
    expect(layout.count).toBe(LANDING_SECTION_IDS.length);
    expect(layout.direct).toBe(true);
    expect(layout.fixed).toBe(0);
    expect(Math.abs(layout.main - layout.sum)).toBeLessThanOrEqual(layout.count);
  });
});

test("the vocabulary wall filters to one intent, and every tile left links to a docs page", async ({
  page,
}) => {
  await page.goto("/");
  const wall = await hydrated(page.locator("#vocabulary"));
  const tiles = wall.locator("[data-vocabulary-tile]");
  const total = await tiles.count();
  expect(total).toBeGreaterThan(0);

  const distribution = wall.getByRole("button", { name: "Distribution", exact: true });
  await distribution.click();
  await expect(distribution).toHaveAttribute("aria-pressed", "true");
  const visible = tiles.filter({ visible: true });
  const hrefs = () =>
    visible.evaluateAll((nodes) =>
      nodes.map((tile) => tile.querySelector("a[href]")?.getAttribute("href") ?? ""),
    );
  await expect
    .poll(async () => (await hrefs()).filter((href) => !href.startsWith("/docs/distribution/")))
    .toEqual([]);
  const shown = await hrefs();
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.length).toBeLessThan(total);
  for (const href of shown) {
    expect((await page.request.get(href)).status(), href).toBe(200);
  }
});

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

test.describe("scroll story", () => {
  const section = (page: Page) => page.locator("#story");
  const steps = (page: Page) => section(page).locator("[data-story-step]");
  /** The live story chart's markup: it changes whenever the story moves the chart. */
  const chartMarkup = (page: Page) =>
    section(page)
      .locator("[data-story-chart] .story-host svg")
      .first()
      .evaluate((svg) => svg.outerHTML);

  /**
   * Scrolls so the step's top sits just past the story's trigger line, as a
   * reader's scroll would. Instant, not the page's smooth scrolling, which is
   * still moving when the frames settle on a loaded machine.
   */
  async function scrollStepToTrigger(page: Page, index: number) {
    await steps(page)
      .nth(index)
      .evaluate((step) => {
        const trigger = innerHeight * (innerWidth >= 1024 ? 0.5 : 0.78);
        scrollBy({ top: step.getBoundingClientRect().top - trigger + 24, behavior: "instant" });
      });
    await settle(page);
  }

  /**
   * Scrolls the step past the trigger until it is current, measuring again on
   * each try, so content above the story that settles late (fonts, islands
   * hydrating) cannot leave the step short of the line.
   */
  async function makeCurrent(page: Page, index: number) {
    await expect(async () => {
      await scrollStepToTrigger(page, index);
      await expect(steps(page).nth(index)).toHaveAttribute("aria-current", "step", {
        timeout: 1000,
      });
    }).toPass();
  }

  test("scrolling makes each paragraph current in turn and each change moves the chart", async ({
    page,
  }) => {
    await page.goto("/");
    await hydrated(section(page));
    const count = await steps(page).count();
    expect(count).toBe(5);

    await makeCurrent(page, 0);
    let previous = await chartMarkup(page);
    for (let index = 1; index < count; index += 1) {
      await makeCurrent(page, index);
      await expect(section(page).locator('[aria-current="step"]')).toHaveCount(1);
      await expect
        .poll(() => chartMarkup(page), `step ${index + 1} changes the chart`)
        .not.toBe(previous);
      previous = await chartMarkup(page);
    }
  });
});

test.describe("motion bench", () => {
  const section = (page: Page) => page.locator("#motion");
  const nextButton = (page: Page) =>
    section(page).getByRole("button", { name: /^(Next month|Back to June)$/ });
  const months = (page: Page) => section(page).locator("[data-motion-months]");
  const excerpt = (page: Page) => section(page).locator("[data-motion-excerpt]");
  /** The live chart's marks: the count follows the number of months shown. */
  const markCount = (page: Page) =>
    section(page).locator('.motion-chart svg:not(.demo-static) [class*="oc-mark"]').count();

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

test.describe("resize frame", () => {
  const section = (page: Page) => page.locator("#responsive");
  const slider = (page: Page) => section(page).getByRole("slider", { name: "Chart width" });
  const valueNow = async (page: Page) => Number(await slider(page).getAttribute("aria-valuenow"));
  /** The library's live chart, not the build-time static SVG it replaces. */
  const liveChart = (page: Page) =>
    section(page).locator("[data-resize-frame] svg:not(.demo-static)").first();
  /**
   * Only the compact layout writes this: it keeps one callout on the line and
   * moves the other (the 2020 low) to a numbered note under the plot.
   */
  const compactNote = (page: Page) => liveChart(page).locator("text.oc-footnotes");
  /** The line that corrects the lede when the chart stays a still. */
  const stillNote = (page: Page) => section(page).locator("[data-still-note]");

  test("without the chart library the frame keeps its still and a line says so", async ({
    page,
  }) => {
    const libraryFailed = page.waitForEvent("console", (message) =>
      message.text().includes("chart library could not be loaded"),
    );
    await page.route(/\/_astro\/chunk-[^/]+\.js$/, (route) => route.abort());
    await page.goto("/");
    await hydrated(section(page));
    await libraryFailed;
    await expect(stillNote(page)).toBeVisible();
    await expect(stillNote(page)).toHaveText(LIVE_UNAVAILABLE_TEXT);
    await expect(section(page).locator("[data-resize-frame] svg.demo-static:visible")).toHaveCount(
      1,
    );
    await expect(liveChart(page)).toHaveCount(0);
  });

  test("once the chart is live the still line stays hidden", async ({ page }) => {
    await page.goto("/");
    await hydrated(section(page));
    await expect(liveChart(page)).toBeVisible();
    await expect(stillNote(page)).toBeHidden();
  });

  test("without JavaScript a line under the frame says it is a still", async ({
    browser,
  }, testInfo) => {
    const context = await browser.newContext({
      ...testInfo.project.use,
      javaScriptEnabled: false,
    });
    const page = await context.newPage();
    await page.goto("/");
    await expect(stillNote(page)).toBeVisible();
    await expect(stillNote(page)).toHaveText(NO_SCRIPT_TEXT);
    await context.close();
  });

  /** At a starting width of 400px or more the live chart shows both callouts inline. */
  async function expectNotCompactYet(page: Page, start: number) {
    await expect(liveChart(page)).toBeVisible();
    if (start >= COMPACT_BELOW_PX) await expect(compactNote(page)).toHaveCount(0);
  }

  async function expectCompact(page: Page) {
    await expect.poll(() => valueNow(page)).toBeLessThan(COMPACT_BELOW_PX);
    await expect(section(page).locator("[data-resize-breakpoint]")).toHaveText(/^\s*compact\s*$/i);
    await expect(compactNote(page)).toContainText("Low: 0.3% in spring 2020");
    await expect(liveChart(page).locator(".oc-annotation-footnote-number")).toHaveCount(1);
  }

  test("dragging the handle below 400px switches the chart to its compact layout", async ({
    page,
  }) => {
    await page.goto("/");
    await hydrated(section(page));
    const start = await valueNow(page);
    await expectNotCompactYet(page, start);
    const target = Math.min(360, start - 40);
    const box = await slider(page).boundingBox();
    if (!box) throw new Error("The resize handle has no box: it is not rendered visibly.");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - (start - target), y, { steps: 12 });
    await page.mouse.up();
    await expectCompact(page);
  });

  test("arrow keys move the handle 20px at a time and reach the compact layout", async ({
    page,
  }) => {
    await page.goto("/");
    await hydrated(section(page));
    const min = Number(await slider(page).getAttribute("aria-valuemin"));
    const start = await valueNow(page);
    await expectNotCompactYet(page, start);
    await slider(page).focus();
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => valueNow(page)).toBe(Math.max(min, start - 20));
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => valueNow(page)).toBe(start);
    for (let press = 0; press < 100 && (await valueNow(page)) >= COMPACT_BELOW_PX; press += 1) {
      await page.keyboard.press("ArrowLeft");
    }
    await expectCompact(page);
  });
});

test.describe("agent session", () => {
  test.use({ hasTouch: true });
  const agents = (page: Page) => page.locator("#agents");
  const transcript = (page: Page) =>
    agents(page).getByRole("list", { name: "Agent session transcript" });
  const button = (page: Page) => agents(page).locator(".agent-play");
  const nextTop = (page: Page) =>
    page
      .locator("#story")
      .evaluate((section) => section.getBoundingClientRect().top + window.scrollY);

  async function open(page: Page) {
    await page.clock.install();
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await page.clock.pauseAt(new Date(Date.now() + 1000));
  }

  async function enter(page: Page) {
    await agents(page)
      .locator(".agent-session")
      .evaluate((session) => {
        session.scrollIntoView({ block: "start", behavior: "instant" });
      });
    await expect(agents(page).locator("astro-island[ssr]")).toHaveCount(0);
    await page.clock.runFor(100);
    await expect(button(page)).toHaveText("Pause");
  }

  async function finished(page: Page) {
    const [firstError] = validateSpec(agentSession.firstSpec).errors;
    expect(firstError?.message, "agentSession.firstSpec fails validateSpec").toBeTruthy();
    expect(validateSpec(agentSession.fixedSpec).valid, "agentSession.fixedSpec passes").toBe(true);
    await expect(agents(page).getByText(firstError?.message ?? "", { exact: false })).toBeVisible();
    await expect(agents(page).getByText("Show the spec")).toBeVisible();
    await expect(agents(page).getByRole("region", { name: /as written$/ })).toBeHidden();
    await expect(
      agents(page).locator(".agent-chart-live svg:not(.demo-static)").first(),
    ).toBeAttached();
    await expect(agents(page).locator(".agent-session").getByRole("status")).toHaveText(
      "The session has finished and the chart is rendered.",
    );
    await expect(button(page)).toHaveText("Replay");
    await expect(transcript(page)).toHaveCSS("min-height", "0px");
  }

  test("waits outside view, holds the section below on start, and plays once to the finished chart", async ({
    page,
  }) => {
    await open(page);
    const finalTranscript = await transcript(page).textContent();
    await page.clock.runFor(60_000);
    await expect(transcript(page)).toHaveText(finalTranscript ?? "");
    await expect(agents(page).locator(".agent-chart-waiting")).toHaveCount(0);
    const before = await nextTop(page);
    await enter(page);
    await expect(agents(page).locator(".agent-chart-waiting")).toBeVisible();
    expect(Math.abs((await nextTop(page)) - before)).toBeLessThanOrEqual(1);

    await page.clock.runFor(1500);
    await button(page).click();
    await expect(button(page)).toHaveText("Play");
    const paused = await transcript(page).textContent();
    await page.clock.runFor(2000);
    await expect(transcript(page)).toHaveText(paused ?? "");
    await button(page).click();
    await expect(button(page)).toHaveText("Pause");
    await page.clock.runFor(60_000);
    await finished(page);
    await page
      .locator("#desk")
      .evaluate((section) => section.scrollIntoView({ behavior: "instant" }));
    await page.clock.runFor(100);
    await agents(page)
      .locator(".agent-session")
      .evaluate((session) => session.scrollIntoView({ behavior: "instant" }));
    await page.clock.runFor(2000);
    await finished(page);
  });

  test("the first transcript click finishes self-play and Replay runs the session again", async ({
    page,
  }) => {
    await open(page);
    await enter(page);
    await page.clock.runFor(1500);
    await transcript(page).click({ position: { x: 20, y: 20 }, force: true });
    await finished(page);
    await page.clock.runFor(2000);
    await finished(page);
    await button(page).click();
    await expect(button(page)).toHaveText("Pause");
    await expect(agents(page).locator(".agent-chart-waiting")).toBeVisible();
    await transcript(page).click({ position: { x: 20, y: 20 }, force: true });
    await expect(button(page)).toHaveText("Pause");
    await page.clock.runFor(60_000);
    await finished(page);
  });

  test("touching down leaves self-play running and completing the tap takes over", async ({
    page,
  }) => {
    await open(page);
    await enter(page);
    await page.clock.runFor(1500);
    const box = await transcript(page).boundingBox();
    if (!box) throw new Error("The agent transcript has no visible box.");
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: box.x + 20, y: box.y + 20 }],
    });
    await expect(button(page)).toHaveText("Pause");
    await expect(agents(page).locator(".agent-session").getByRole("status")).toBeEmpty();
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await finished(page);
    await touch.detach();
  });

  test("reduced motion keeps the finished transcript and live chart without starting", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    const finalTranscript = await transcript(page).textContent();
    const before = await nextTop(page);
    await agents(page)
      .locator(".agent-session")
      .evaluate((session) => session.scrollIntoView({ behavior: "instant" }));
    await expect(agents(page).locator("astro-island[ssr]")).toHaveCount(0);
    await page.clock.runFor(60_000);
    await expect(transcript(page)).toHaveText(finalTranscript ?? "");
    await expect(button(page)).toHaveCount(0);
    await expect(agents(page).locator(".agent-chart-waiting")).toHaveCount(0);
    await expect(
      agents(page).locator(".agent-chart-live svg:not(.demo-static)").first(),
    ).toBeAttached();
    expect(Math.abs((await nextTop(page)) - before)).toBeLessThanOrEqual(1);
  });
});

test("the hero and closing band each hold one package-manager install command; #start offers a copyable command per framework", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("tablist", { name: "Package manager" })).toHaveCount(2);
  const hero = page.locator("#desk [data-install-command]");
  await expect(hero).toHaveCount(1);
  await hero
    .getByRole("tablist", { name: "Package manager" })
    .getByRole("tab", { name: "pnpm" })
    .click();
  await expect(hero.getByRole("tabpanel")).toContainText("pnpm add @opendata-ai/openchart-react");

  const closing = page.locator("#install [data-install-command]");
  await expect(closing).toHaveCount(1);
  await closing.getByRole("tab", { name: "bun", exact: true }).click();
  await expect(closing.getByRole("tabpanel")).toContainText("bun add @opendata-ai/openchart-react");

  const start = await hydrated(page.locator("#start"));
  await expect(start.locator("[data-install-command]")).toHaveCount(0);
  const frameworks = start.locator("[data-framework-bench]");
  for (const label of ["React", "Vue", "Svelte", "Vanilla"]) {
    await frameworks.getByRole("tab", { name: label, exact: true }).click();
    const panel = frameworks.getByRole("tabpanel");
    await expect(panel).toContainText(`npm install @opendata-ai/openchart-${label.toLowerCase()}`);
    await expect(
      panel.getByRole("button", { name: `Copy the ${label} install command` }),
    ).toBeVisible();
  }
});

test("framework tabs switch the install and usage code and share the choice with docs demos", async ({
  page,
}) => {
  await page.goto("/");
  const bench = (section: Locator) => section.locator("[data-framework-bench]");
  let frameworks = bench(await hydrated(page.locator("#start")));
  const panelText = async () =>
    ((await frameworks.getByRole("tabpanel").textContent()) ?? "").replace(/npm install \S+/, "");

  await frameworks.getByRole("tab", { name: "React", exact: true }).click();
  await expect(frameworks.getByRole("tabpanel")).toContainText(
    "npm install @opendata-ai/openchart-react",
  );
  const reactUsage = await panelText();
  // The code is the second story: its panel is capped near 16rem and scrolls inside.
  const codeHeight = await frameworks
    .getByRole("tabpanel")
    .locator("pre")
    .evaluate((pre) => pre.getBoundingClientRect().height);
  expect(codeHeight).toBeLessThanOrEqual(16 * 16 + 1);
  const vue = frameworks.getByRole("tab", { name: "Vue", exact: true });
  await vue.click();
  await expect(vue).toHaveAttribute("aria-selected", "true");
  await expect(frameworks.getByRole("tabpanel")).toContainText(
    "npm install @opendata-ai/openchart-vue",
  );
  expect(await panelText()).not.toBe(reactUsage);

  await page.goto(BAR);
  // Docs demos keep their code closed until asked; open the first figure's code.
  const demo = page.locator("[data-demo]").first();
  await demo.locator("[data-demo-toggle]").click();
  await expect(demo.locator('[data-demo-panel="vue"]')).toBeVisible();
  await demo.locator('[data-demo-tab="svelte"]').click();
  await page.goto("/");
  frameworks = bench(await hydrated(page.locator("#start")));
  await expect(frameworks.getByRole("tab", { name: "Svelte", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(frameworks.getByRole("tabpanel")).toContainText(
    "npm install @opendata-ai/openchart-svelte",
  );
});

/** The tallest gap a section may leave between its last content and the next rule. */
const MAX_EMPTY_BAND_PX = 120;

test("at 1440x900 no empty band over 120px sits after the wall, the featured figures or the install band", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.locator("#vocabulary").scrollIntoViewIfNeeded();
  await page.locator("footer").scrollIntoViewIfNeeded();
  await settle(page);
  const bands = await page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
    const gap = (above: string, below: string) =>
      (box(below)?.top ?? Number.NaN) - (box(above)?.bottom ?? Number.NaN);
    return {
      "start bench to the agents rule": gap(
        "#start [data-framework-bench]",
        "#agents .landing-rule",
      ),
      "wall to featured figures": gap("#vocabulary .wall-grid", "#vocabulary [data-featured]"),
      "featured figures to the install band": gap("#vocabulary [data-featured]", "#install"),
      "install band to the footer rule": gap("#install", "footer .rule-axis"),
    };
  });
  for (const [where, height] of Object.entries(bands)) {
    expect(height, where).toBeGreaterThanOrEqual(0);
    expect(height, where).toBeLessThanOrEqual(MAX_EMPTY_BAND_PX);
  }
  expect(bands["install band to the footer rule"]).toBe(0);
});

test("at 1440x900 every section boundary is one top padding, never two stacked", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const paddings = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-landing-section]")].map((section) => {
      const style = getComputedStyle(section);
      return {
        id: section.id,
        top: Number.parseFloat(style.paddingTop),
        bottom: Number.parseFloat(style.paddingBottom),
      };
    }),
  );
  expect(paddings.length).toBeGreaterThan(1);
  for (const { id, top, bottom } of paddings) {
    expect(bottom, `${id} bottom padding`).toBe(id === "install" ? top : 0);
    expect(top, `${id} top padding`).toBeLessThanOrEqual(MAX_EMPTY_BAND_PX);
  }
});

/** The featured figures' boxes, by their place in the grid. */
async function featuredBoxes(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/");
  await page.locator("#vocabulary [data-featured]").scrollIntoViewIfNeeded();
  await settle(page);
  return page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document
        .querySelector(`#vocabulary [data-featured]${selector}`)
        ?.getBoundingClientRect();
      if (!rect) throw new Error(`No featured element matches "${selector}".`);
      return { top: rect.top, bottom: rect.bottom, width: rect.width };
    };
    return {
      grid: box(""),
      dominant: box(' [data-place="dominant"]'),
      side: box(' [data-place="side"]'),
      full: box(' [data-place="full"]'),
    };
  });
}

test("at three columns the tile map stands beside the symbol map for its whole height", async ({
  page,
}) => {
  const { dominant, side, full } = await featuredBoxes(page, 1000);
  expect(Math.abs(side.top - dominant.top)).toBeLessThanOrEqual(1);
  expect(Math.abs(side.bottom - dominant.bottom)).toBeLessThanOrEqual(1);
  expect(full.top).toBeGreaterThanOrEqual(dominant.bottom);
});

test("at two columns each featured figure takes the full row", async ({ page }) => {
  const { grid, dominant, side, full } = await featuredBoxes(page, 700);
  for (const figure of [dominant, side, full]) {
    expect(Math.abs(figure.width - grid.width)).toBeLessThanOrEqual(1);
  }
});

test("at 390px wide nothing scrolls horizontally", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await scrollThrough(page);
  const { scroll, past } = await sidewaysOverflow(page);
  expect(scroll).toBeLessThanOrEqual(0);
  expect(past).toBeLessThanOrEqual(0);
});

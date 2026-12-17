/**
 * Browser tests for the landing page as a whole, run on the desktop and mobile
 * projects: axe after a full scroll, the page with reduced motion, the
 * vocabulary wall, the install commands and framework tabs, and the spacing
 * between sections. Each section's own behavior has its own landing-*.spec.ts.
 */
import { expect, type Locator, type Page } from "@playwright/test";
import { LANDING_SECTION_IDS } from "../src/landing/copy";
import { pageViolations } from "./axe";
import { collectErrors, hydrated, scrollThrough, settle } from "./landing.test-support";
import { sidewaysOverflow } from "./layout";
import { test } from "./test";

const BAR = "/docs/comparison/bar/";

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

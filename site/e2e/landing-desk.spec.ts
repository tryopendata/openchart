/**
 * The hero desk: its one self-played change, the editorial form tabs and fuel
 * spotlight, and axe and overflow across all four forms. Timers that drive the
 * hero run on Playwright's clock, so no test sleeps.
 */
import { expect, type Page } from "@playwright/test";
import { pageViolations } from "./axe";
import { hydrated, settle } from "./landing.test-support";
import { sidewaysOverflow } from "./layout";
import { test } from "./test";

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

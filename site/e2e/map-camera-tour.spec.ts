/**
 * The earthquake camera tour on the scrollytelling page: a region's state
 * button moves the live map's camera through the library's tween, and under
 * reduced motion it jumps straight to the region.
 */
import { expect, type Page } from "@playwright/test";
import { test } from "./test";

const CAMERA = ".demo-live [data-oc-map-camera]";

/**
 * Opens the tour, waits for the live map with its state buttons, and starts
 * sampling the camera group's transform on every animation frame.
 */
async function openTour(page: Page) {
  await page.goto("/docs/behavior/scrollytelling/");
  const figure = page.locator('[data-demo="maps/earthquake-tour"]');
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.locator(CAMERA)).toBeAttached();
  await expect(figure.locator("svg.oc-animate")).toHaveCount(0);
  const westernPacific = figure.getByRole("button", { name: "Western Pacific" });
  await expect(westernPacific).toBeVisible();
  await expect(figure.locator(CAMERA)).not.toHaveAttribute("transform");
  await figure.evaluate(
    (element, selector) => {
      const samples: (string | null)[] = [];
      (window as unknown as { cameraSamples: typeof samples }).cameraSamples = samples;
      const sample = () => {
        samples.push(element.querySelector(selector)?.getAttribute("transform") ?? null);
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    },
    CAMERA.replace(".demo-live ", ""),
  );
  return { figure, westernPacific };
}

/** The distinct transforms sampled after the click, once the camera has settled on its focus. */
async function settledTransforms(page: Page, figure: ReturnType<Page["locator"]>) {
  await expect(figure.locator(CAMERA)).toHaveAttribute("transform", /scale/);
  // The camera has settled once a few frames in a row read the same transform.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const { cameraSamples } = window as unknown as { cameraSamples: (string | null)[] };
        const last = cameraSamples.slice(-5);
        return last.length === 5 && new Set(last).size === 1 && last[0] !== null;
      }),
    )
    .toBe(true);
  const samples = await page.evaluate(
    () => (window as unknown as { cameraSamples: (string | null)[] }).cameraSamples,
  );
  return [...new Set(samples.filter((value) => value !== null))];
}

test("a region button tweens the map camera over several frames", async ({ page }) => {
  const { figure, westernPacific } = await openTour(page);
  await westernPacific.click();
  await expect(westernPacific).toHaveAttribute("aria-pressed", "true");
  const transforms = await settledTransforms(page, figure);
  expect(transforms.length).toBeGreaterThan(2);
  await expect(
    figure.getByRole("status").filter({ hasText: "Showing: Western Pacific" }),
  ).toBeAttached();
});

test("under reduced motion a region button moves the camera in one step", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { figure, westernPacific } = await openTour(page);
  await westernPacific.click();
  const transforms = await settledTransforms(page, figure);
  expect(transforms).toHaveLength(1);
});

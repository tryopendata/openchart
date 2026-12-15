import { expect } from "@playwright/test";
import { test } from "./test";

test("the world tour reveals state lines, fits all Austin districts and returns home @controls", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
  await page.goto("/docs/behavior/sequences/");
  const demo = page.locator('[data-demo="maps/world-to-austin"]');
  const stage = demo.locator("[data-demo-stage]");
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toHaveAttribute("data-demo-live", "");
  await page.clock.pauseAt(new Date("2026-01-01T12:01:00Z"));

  const map = demo.locator(".demo-live svg.oc-map");
  const camera = map.locator("[data-oc-map-camera]");
  const states = map.locator('[data-geo-layer-id="states"]');
  const go = (name: string) => demo.getByRole("button", { name, exact: true }).press("Enter");
  const zoom = () => camera.evaluate((node) => (node as SVGGraphicsElement).getCTM()?.a ?? 1);
  await expect(camera).not.toHaveAttribute("transform");
  await expect(states).toHaveAttribute("display", "none");

  await go("United States");
  await page.clock.runFor(200);
  const moving = await zoom();
  await page.clock.runFor(900);
  const country = await zoom();
  expect(moving).toBeGreaterThan(1);
  expect(moving).toBeLessThan(country);
  await expect(states).toBeVisible();
  await go("Texas");
  await page.clock.runFor(900);
  const texas = await zoom();
  expect(texas).toBeGreaterThan(country);
  await expect(map.locator(".oc-map-labels")).toHaveText("Austin");

  await go("Austin");
  await page.clock.runFor(1500);
  await expect(states).toHaveAttribute("display", "none");
  await expect(map.locator(".oc-map-labels")).toHaveText("District 9");
  const districts = await map.evaluate((svg) => {
    const frame = svg.getBoundingClientRect();
    return Array.from(svg.querySelectorAll('path[data-feature-id^="austin-"]'), (path) => {
      const box = path.getBoundingClientRect();
      return {
        id: path.getAttribute("data-feature-id"),
        inside:
          box.left >= frame.left &&
          box.right <= frame.right &&
          box.top >= frame.top &&
          box.bottom <= frame.bottom,
        fill: getComputedStyle(path).fill,
        height: box.height,
      };
    });
  });
  expect(districts.map(({ id }) => id).sort()).toEqual(
    Array.from({ length: 10 }, (_, index) => `austin-${index + 1}`).sort(),
  );
  for (const district of districts) {
    expect(district.inside).toBe(true);
    expect(district.height).toBeGreaterThan(12);
    expect(district.fill).toBe(
      district.id === "austin-9" ? "rgb(212, 119, 40)" : "rgb(102, 192, 195)",
    );
  }
  await go("World");
  await page.clock.runFor(600);
  expect(await zoom()).toBeGreaterThan(1);
  await page.clock.runFor(1200);
  await expect(camera).not.toHaveAttribute("transform");
  await expect(map.locator(".oc-map-labels")).toHaveText("Austin");
});

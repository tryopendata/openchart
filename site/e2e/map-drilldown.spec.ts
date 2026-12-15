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

test("moving from Texas into a district shows that district’s 311 requests", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/docs/behavior/sequences/");
  const demo = page.locator('[data-demo="maps/world-to-austin"]');
  await demo.scrollIntoViewIfNeeded();
  await demo.getByRole("button", { name: "Austin", exact: true }).click();
  const map = demo.locator(".demo-live svg.oc-map");
  const district = map.locator('path[data-feature-id="austin-6"]');
  const point = await district.evaluate((path: SVGPathElement) => {
    const box = path.getBoundingClientRect();
    const matrix = path.getScreenCTM()?.inverse();
    for (let y = box.top + 3; y < box.bottom; y += 3) {
      for (let x = box.left + 3; x < box.right; x += 3) {
        if (path.isPointInFill(new DOMPoint(x, y).matrixTransform(matrix))) return { x, y };
      }
    }
    throw new Error("District 6 has no visible interior.");
  });
  const left = await map.evaluate((svg) => svg.getBoundingClientRect().left);
  await page.mouse.move(left + 35, point.y);
  await expect(map.locator('[data-feature-id="texas"]')).toHaveClass(/--hover/);
  await page.mouse.move(point.x, point.y);
  await expect(district).toHaveClass(/--hover/);
  await expect(demo.locator(".oc-tooltip")).toContainText("13,207");
});

test("reselecting the same place restores the framing after reader zoom", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/docs/behavior/sequences/");
  const demo = page.locator('[data-demo="maps/world-to-austin"]');
  await demo.scrollIntoViewIfNeeded();
  const map = demo.locator(".demo-live svg.oc-map");
  const camera = map.locator("[data-oc-map-camera]");
  for (const name of ["World", "Austin"]) {
    const button = demo.getByRole("button", { name, exact: true });
    await button.click();
    const before = await camera.getAttribute("transform");
    await map.press(name === "World" ? "+" : "-");
    expect(await camera.getAttribute("transform")).not.toBe(before);
    await button.click();
    expect(await camera.getAttribute("transform")).toBe(before);
  }
});

test("switching on reduced motion finishes an active map zoom", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
  await page.goto("/docs/behavior/sequences/");
  const demo = page.locator('[data-demo="maps/world-to-austin"]');
  await demo.scrollIntoViewIfNeeded();
  const camera = demo.locator(".demo-live [data-oc-map-camera]");
  await expect(camera).toBeAttached();
  await page.clock.pauseAt(new Date("2026-01-01T12:01:00Z"));
  await demo.getByRole("button", { name: "Austin", exact: true }).press("Enter");
  await page.clock.runFor(250);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.runFor(32);
  await expect
    .poll(() => camera.evaluate((node) => (node as SVGGraphicsElement).getCTM()?.a ?? 1))
    .toBeGreaterThan(150);
});

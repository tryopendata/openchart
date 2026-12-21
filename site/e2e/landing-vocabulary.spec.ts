/** Checks the Network's painted extent, including a resize after its camera has settled. */
import { expect, type Locator } from "@playwright/test";
import { test } from "./test";

async function networkFrame(stage: Locator) {
  return stage.evaluate((tile) => {
    const canvas = tile.querySelector("canvas");
    const context = canvas?.getContext("2d");
    if (!canvas || !context) throw new Error("Expected a live Network canvas");
    const { width, height } = canvas;
    const pixels = context.getImageData(0, 0, width, height).data;
    let left = width;
    let top = height;
    let right = 0;
    let bottom = 0;
    // The canvas is transparent. Measure the solid ink, ignoring antialiasing and glow.
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if ((pixels[(y * width + x) * 4 + 3] ?? 0) < 180) continue;
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
    }
    const box = canvas.getBoundingClientRect();
    const cell = tile.getBoundingClientRect();
    return {
      coverage: ((right - left) * box.width) / (width * cell.width),
      left: box.left + (left * box.width) / width - cell.left,
      right: cell.right - box.left - (right * box.width) / width,
      top: box.top + (top * box.height) / height - cell.top,
      bottom: cell.bottom - box.top - (bottom * box.height) / height,
    };
  });
}

async function expectFramed(stage: Locator) {
  const canvas = stage.locator("canvas");
  await expect(canvas).toBeVisible();
  let previous = "";
  await expect
    .poll(async () => {
      const frame = await networkFrame(stage);
      const current = JSON.stringify(frame);
      const stable = previous === current;
      previous = current;
      return stable && frame.coverage > 0;
    })
    .toBe(true);
  const { coverage, left, right, top, bottom } = await networkFrame(stage);
  expect.soft(coverage).toBeGreaterThan(0.6);
  expect.soft(Math.min(left, right, top, bottom)).toBeGreaterThan(1);
  expect.soft(Math.abs(left - right)).toBeLessThan(6);
}

test("Network fills the tile with room on every side, even after resizing to a narrow phone", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#vocabulary=flow");
  const network = page
    .locator("[data-vocabulary-tile]")
    .filter({ has: page.getByRole("link", { name: "Network", exact: true }) });
  const stage = network.locator("[data-demo-stage]");
  await stage.scrollIntoViewIfNeeded();
  await expectFramed(stage);
  await page.setViewportSize({ width: 330, height: 800 });
  await expectFramed(stage);

  const wall = page.locator("#vocabulary");
  await wall.getByRole("button", { name: "Correlation" }).click();
  await expect(stage).toBeHidden();
  await page.locator("[data-theme-toggle]").click();
  await wall.getByRole("button", { name: "Flow and networks" }).click();
  await expectFramed(stage);
});

import { expect, test } from '@playwright/test';

test('narrow electricity panels restore visible donuts and keep their legends', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?story=testing--fixtures--electricity-mix&mode=preview');
  const charts = page.locator('svg.oc-chart');
  await expect(charts).toHaveCount(2);
  await page.evaluate(() => document.fonts.ready);
  for (const chart of await charts.all()) {
    await expect(chart.locator('.oc-mark-label')).toHaveCount(0);
    await expect(chart.locator('.oc-legend')).toBeVisible();
    await expect.poll(() => chart.locator('.oc-mark-arc path').evaluateAll((paths) => {
      const boxes = paths.map((path) => {
        if (!(path instanceof SVGGraphicsElement)) throw new Error('Expected an SVG path');
        return path.getBBox();
      });
      return Math.max(...boxes.map((box) => box.x + box.width)) - Math.min(...boxes.map((box) => box.x));
    })).toBeGreaterThan(100);
  }
});

test('unaffixed full-circle browser-share labels fit at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?story=charts--pie-and-donut&mode=preview');
  const svg = page.locator('svg.oc-chart').filter({ has: page.locator('[data-series="Chrome"]') }).first();
  const labels = svg.locator('.oc-mark-arc .oc-mark-label');
  await expect(labels).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => labels.evaluateAll((nodes) => nodes.map((node) => {
    const box = node.getBoundingClientRect();
    const svgBox = node.closest('svg')!.getBoundingClientRect();
    return box.left >= svgBox.left && box.right <= svgBox.right;
  }))).toEqual([true, true, true, true]);
});

for (const width of [330, 360, 656, 680]) {
  for (const axisTick of [12, 14]) {
    test(`half-sweep labels fit at ${width}px and ${axisTick}px ticks`, async ({ page }) => {
      await page.goto(`/?story=testing--fixtures--half-sweep-donut&mode=preview&chartWidth=${width}&axisTick=${axisTick}`);
      const svg = page.locator('svg.oc-chart');
      const labels = svg.locator('.oc-mark-arc .oc-mark-label');
      await expect(labels).toHaveCount(4);
      await page.evaluate(() => document.fonts.ready);
      await expect.poll(() => labels.evaluateAll((nodes) => nodes.map((node) => {
        const box = node.getBoundingClientRect();
        const svgBox = node.closest('svg')!.getBoundingClientRect();
        return box.left >= svgBox.left && box.right <= svgBox.right && box.top >= svgBox.top && box.bottom <= svgBox.bottom;
      }))).toEqual([true, true, true, true]);
      await expect(svg).toHaveAttribute('viewBox', `0 0 ${width} 446`);
    });
  }
}

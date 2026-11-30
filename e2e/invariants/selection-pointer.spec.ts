/** Pointer hit testing through the reader overlay and SVG bounds need browser geometry, unavailable in happy-dom. */
import { expect, test } from '@playwright/test';

function screenBounds(element: SVGGraphicsElement) {
  const bounds = element.getBBox();
  const matrix = element.getScreenCTM()!;
  const start = new DOMPoint(bounds.x, bounds.y).matrixTransform(matrix);
  const end = new DOMPoint(bounds.x + bounds.width, bounds.y + bounds.height).matrixTransform(matrix);
  return { x: start.x, y: start.y, width: end.x - start.x, height: end.y - start.y };
}

test('picks a line and an inline y tick through the crosshair overlay', async ({ page }) => {
  await page.goto('/?story=testing--selection-and-placement--selection-and-placement&mode=preview');
  const svg = page.locator('.oc-chart');
  await expect(svg).toBeVisible();
  const root = await svg.elementHandle();
  await page.getByRole('button', { name: 'Read', exact: true }).click();
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  expect(await svg.evaluate((element, previous) => element === previous, root)).toBe(true);

  const line = page.locator('[data-mark-id][data-series="Germany"] path').first();
  const point = await line.evaluate((element: SVGPathElement) => {
    const p = element.getPointAtLength(element.getTotalLength() * 0.72);
    const screen = new DOMPoint(p.x, p.y).matrixTransform(element.getScreenCTM()!);
    return { x: screen.x, y: screen.y };
  });
  await page.mouse.move(point.x, point.y);
  await expect(page.locator('[role="tooltip"]')).toBeVisible();
  await page.mouse.click(point.x, point.y);
  await expect(page.locator('pre')).toContainText('"type":"series","series":"Germany","path":"/encoding/color"');
  await expect(page.locator('.oc-selection-overlay rect')).toHaveAttribute('stroke', '#c04e25');

  const tick = page.locator('[data-axis="y"] .oc-axis-tick').filter({ hasText: '6.5' });
  const box = await tick.boundingBox();
  if (!box) throw new Error('Missing inline y tick');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('[data-axis="y"]')).toHaveClass(/oc-editable-hover/);
  await expect(page.locator('[data-axis="y"]')).toHaveCSS('outline-style', 'none');
  const hover = await page.locator('.oc-axis-hover-overlay rect').boundingBox();
  const plot = await page.locator('[data-voronoi-overlay]').boundingBox();
  if (!hover || !plot) throw new Error('Missing axis hover outline or plot');
  expect(hover.width).toBeLessThan(plot.width / 2);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('pre')).toContainText('"type":"axis","axis":"y","path":"/encoding/y/axis"');
  await expect(page.locator('.oc-selection-overlay rect')).toHaveCount(1);
  const outline = await page.locator('.oc-selection-overlay rect').boundingBox();
  if (!outline || !plot) throw new Error('Missing selection outline or plot');
  expect(outline.width).toBeLessThan(plot.width / 2);
});

test('outlines a translated pie series in root coordinates', async ({ page }) => {
  await page.goto('/?story=testing--selection-and-placement--selection-and-placement&mode=preview');
  const mounted = await page.evaluateHandle(async (url) => {
    const { createChart } = await import(url);
    const host = document.createElement('div');
    host.style.width = '600px'; host.style.height = '400px'; document.body.replaceChildren(host);
    const chart = createChart(host, {
      mark: 'arc', animation: false,
      data: [{ country: 'Germany', value: 30 }, { country: 'France', value: 70 }],
      encoding: { color: { field: 'country', type: 'nominal' }, theta: { field: 'value', type: 'quantitative' } },
    }, { interaction: 'select', autoResize: false });
    chart.select({ type: 'series', series: 'Germany' });
    return chart;
  }, `/@fs${process.cwd()}/packages/vanilla/src/mount.ts`);
  try {
    const mark = await page.locator('[data-mark-id][data-series="Germany"]').evaluate(screenBounds);
    const outline = await page.locator('.oc-selection-overlay rect').evaluate(screenBounds);
    expect(outline.x).toBeCloseTo(mark.x - 4, 0);
    expect(outline.y).toBeCloseTo(mark.y - 4, 0);
    expect(outline.width).toBeCloseTo(mark.width + 8, 0);
    expect(outline.height).toBeCloseTo(mark.height + 8, 0);
  } finally { await mounted.evaluate((chart) => chart.destroy()); }
});

test('selects a canvas chart axis with a real pointer', async ({ page }) => {
  await page.goto('/?story=testing--selection-and-placement--selection-and-placement&mode=preview');
  const mounted = await page.evaluateHandle(async (url) => {
    const { createChart } = await import(url);
    const host = document.createElement('div');
    host.style.width = '600px'; host.style.height = '400px'; document.body.replaceChildren(host);
    return createChart(host, {
      mark: 'point', animation: false, data: [{ x: 1, y: 2 }, { x: 2, y: 4 }],
      encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
    }, { interaction: 'select', renderer: 'canvas', autoResize: false,
      onSelect: (ref: unknown) => { host.dataset.selected = JSON.stringify(ref); },
    });
  }, `/@fs${process.cwd()}/packages/vanilla/src/mount.ts`);
  try {
    const tick = page.locator('[data-axis="y"] .oc-axis-tick').first();
    const box = await tick.boundingBox();
    if (!box) throw new Error('Missing canvas chart axis');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('[data-selected]')).toHaveAttribute('data-selected',
      JSON.stringify({ type: 'axis', axis: 'y', path: '/encoding/y/axis' }));
  } finally { await mounted.evaluate((chart) => chart.destroy()); }
});

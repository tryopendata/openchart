/** One selected mark is outlined where it is drawn (#264). Needs real hit testing and boxes. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, type Page, test } from '@playwright/test';

const moduleUrl = `/@fs${process.cwd()}/packages/vanilla/src/mount.ts`;
const fixture = '/?story=testing--selection-and-placement--selection-and-placement&mode=preview';

const bars: ChartSpec = {
  mark: 'bar', animation: false, labels: true,
  data: ['a', 'b'].flatMap((c) => ['N', 'S'].map((s, i) => ({ c, s, v: 20 + i * 10 }))),
  encoding: {
    x: { field: 'c', type: 'nominal' },
    y: { field: 'v', type: 'quantitative' },
    color: { field: 's', type: 'nominal' },
  },
};

async function mount(page: Page, spec: ChartSpec, scale = 1) {
  await page.goto(fixture);
  await expect(page.locator('.oc-chart')).toBeVisible();
  await page.evaluate(async ({ url, spec, scale }) => {
    const { createChart } = await import(url);
    const host = document.createElement('div');
    host.id = 'host';
    host.style.cssText = `width:400px;height:320px;transform:scale(${scale});transform-origin:0 0`;
    document.body.replaceChildren(host);
    const chart = createChart(host, spec, {
      interaction: 'select', markSelection: 'mark', autoResize: false });
    Object.assign(window, { chart });
  }, { url: moduleUrl, spec, scale });
}

/** Screen box of a mark's shape, in a facet panel when given. */
const shape = (page: Page, key: string, panel?: string) =>
  page.evaluate(({ key, panel }) => {
    const mark = [...document.querySelectorAll('#host [data-mark-id]')].find((el) =>
      el.getAttribute('data-key') === key
      && (!panel || el.closest('[data-facet]')?.getAttribute('data-facet') === panel))!;
    const { x, y, width, height } = mark.querySelector('rect, path')!.getBoundingClientRect();
    return { x, y, width, height };
  }, { key, panel });

/** The one outline surrounds the shape, within the space it leaves around a mark. */
async function expectOutlined(page: Page, box: Awaited<ReturnType<typeof shape>>) {
  const outline = page.locator('#host .oc-selection-overlay rect');
  await expect(outline).toHaveCount(1);
  const drawn = (await outline.boundingBox())!;
  expect(Math.abs(drawn.x - box.x)).toBeLessThan(8);
  expect(Math.abs(drawn.x + drawn.width - box.x - box.width)).toBeLessThan(8);
  expect(drawn.y).toBeLessThanOrEqual(box.y);
  expect(drawn.y + drawn.height).toBeGreaterThanOrEqual(box.y + box.height);
  expect(drawn.height - box.height).toBeLessThan(32);
}

const selected = (page: Page) =>
  page.evaluate(() => (window as unknown as { chart: { getSelectedElement(): unknown } })
    .chart.getSelectedElement());

const centre = (box: { x: number; y: number; width: number; height: number }) =>
  [box.x + box.width / 2, box.y + box.height / 2] as const;

for (const scale of [1, 0.5]) {
  test(`outlines the clicked stack segment at scale ${scale}`, async ({ page }) => {
    await mount(page, bars, scale);
    const box = await shape(page, 'S|b');
    await page.mouse.click(...centre(box));
    expect(await selected(page)).toEqual({
      type: 'mark', key: 'S|b', series: 'S', path: '/encoding/color' });
    await expectOutlined(page, box);
  });
}

test('outlines the clicked panel of a faceted chart', async ({ page }) => {
  await mount(page, {
    ...bars,
    encoding: {
      x: { field: 's', type: 'nominal' }, y: bars.encoding.y,
      facet: { field: 'c', type: 'nominal' },
    },
  });
  const box = await shape(page, '|N', 'b');
  await page.mouse.click(...centre(box));
  expect(await selected(page)).toEqual({
    type: 'mark', key: '|N', facetInstance: 'b', path: '/mark' });
  await expectOutlined(page, box);
});

test('selects a segment through its value label', async ({ page }) => {
  await mount(page, bars);
  // Labels sit in their own layer above the marks.
  const segment = await shape(page, 'N|a');
  const boxes = await Promise.all(
    (await page.locator('#host .oc-mark-labels text').all()).map((text) => text.boundingBox()));
  const label = boxes.find((box) => box && centre(box)[0] > segment.x
    && centre(box)[0] < segment.x + segment.width && centre(box)[1] > segment.y
    && centre(box)[1] < segment.y + segment.height)!;
  await page.mouse.click(...centre(label));
  expect(await selected(page)).toMatchObject({ type: 'mark', key: 'N|a' });
});

test('keeps a segment outlined while its stack is still entering', async ({ page }) => {
  await mount(page, { ...bars, animation: { enter: { duration: 60_000 } } });
  await expect(page.locator('#host .oc-stack-reveal').first()).toBeAttached();
  await page.evaluate(() => (window as unknown as { chart: { select(ref: unknown): void } })
    .chart.select({ type: 'mark', key: 'N|a' }));
  await expect(page.locator('#host .oc-selection-overlay rect')).toHaveCount(1);
  expect(await selected(page)).toEqual({ type: 'mark', key: 'N|a', path: '/encoding/color' });
});

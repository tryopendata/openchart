/** A click near a line means the series the hover raises there (#265). Needs real hit testing. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, type Page, test } from '@playwright/test';

const moduleUrl = `/@fs${process.cwd()}/packages/vanilla/src/mount.ts`;
const fixture = '/?story=testing--selection-and-placement--selection-and-placement&mode=preview';

const trend = (mark: 'line' | 'area', extra: Partial<ChartSpec> = {}): ChartSpec => ({
  mark, animation: false,
  data: ['Low', 'High'].flatMap((s, i) =>
    [1, 2, 3, 4, 5].map((x) => ({ x, y: 10 + x + i * 60, s }))),
  encoding: {
    x: { field: 'x', type: 'quantitative' },
    y: { field: 'y', type: 'quantitative', scale: { domain: [0, 100] }, ...(mark === 'area' ? { stack: null } : {}) },
    color: { field: 's', type: 'nominal' },
  },
  ...extra,
});

interface Setup { interaction?: 'read' | 'select' | 'edit'; scale?: number }

/** Mount a chart whose events land on `window.seen`. */
async function mount(page: Page, spec: ChartSpec, { interaction, scale = 1 }: Setup = {}) {
  await page.goto(fixture);
  await expect(page.locator('.oc-chart')).toBeVisible();
  await page.evaluate(async ({ url, spec, interaction, scale }) => {
    const { createChart } = await import(url);
    const host = document.createElement('div');
    host.id = 'host';
    host.style.cssText = `width:340px;height:320px;transform:scale(${scale});transform-origin:0 0`;
    document.body.replaceChildren(host);
    const seen = { marks: [] as unknown[], selected: [] as unknown[], deselected: 0, clicks: 0 };
    host.addEventListener('click', () => { seen.clicks++; });
    const chart = createChart(host, spec, {
      interaction, autoResize: false,
      onMarkClick: (event: { series?: string }) => seen.marks.push(event.series),
      onSelect: (ref: { type: string; series?: string }) => seen.selected.push(ref.series ?? ref.type),
      onDeselect: () => { seen.deselected++; },
    });
    Object.assign(window, { seen, chart });
  }, { url: moduleUrl, spec, interaction, scale });
}

const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: unknown }).seen);

/** Click a number of screen pixels above a series' third point, found from the layout. */
async function clickNear(page: Page, series: string, above: number) {
  const point = await page.evaluate((name) => {
    const { chart } = window as unknown as { chart: { layout: { marks: {
      type: string; seriesKey?: string; dataPoints?: { x: number; y: number }[] }[] } } };
    const mark = chart.layout.marks.find((m) => m.dataPoints && m.seriesKey === name)!;
    const svg = document.querySelector<SVGSVGElement>('#host svg.oc-chart')!;
    const { x, y } = mark.dataPoints![2];
    const screen = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()!);
    return { x: screen.x, y: screen.y };
  }, series);
  await page.mouse.click(point.x, point.y - above);
}

for (const mark of ['line', 'area'] as const) {
  for (const above of [0, 4, 16]) {
    test(`selects a ${mark} clicked ${above}px above it`, async ({ page }) => {
      await mount(page, trend(mark), { interaction: 'select' });
      await clickNear(page, 'High', above);
      expect(await seen(page)).toEqual({ marks: ['High'], selected: ['High'], deselected: 0, clicks: 1 });
    });
  }
}

test('picks the nearer of two lines, and clears past the reach of both', async ({ page }) => {
  await mount(page, trend('line'), { interaction: 'select' });
  await clickNear(page, 'Low', 6);
  await clickNear(page, 'High', -6);
  await clickNear(page, 'High', -50);
  expect(await seen(page)).toEqual({
    marks: ['Low', 'High'], selected: ['Low', 'High'], deselected: 2, clicks: 3,
  });
});

for (const interaction of ['read', 'select'] as const) {
  test(`takes the edge near the click over the fill it is inside in ${interaction} mode`, async ({ page }) => {
    await mount(page, trend('area'), { interaction });
    // Low's edge runs through High's fill, and the last click is in the fill far from both edges.
    await clickNear(page, 'Low', 6);
    await clickNear(page, 'High', -50);
    expect((await seen(page) as { marks: unknown }).marks).toEqual(['Low', 'High']);
  });
}

for (const [name, spec, setup] of [
  ['read mode', trend('line'), { interaction: 'read' }],
  ['a chart with series search', trend('line', { seriesSearch: true }), { interaction: 'select' }],
] as const) {
  test(`reports mark clicks on and near a line in ${name}`, async ({ page }) => {
    await mount(page, spec, setup);
    await clickNear(page, 'High', 0);
    await clickNear(page, 'High', 10);
    await clickNear(page, 'High', -50);
    expect(await seen(page)).toEqual({ marks: ['High', 'High'], selected: [], deselected: 0, clicks: 3 });
  });
}

test('selects a line the entrance has not drawn yet', async ({ page }) => {
  // A long entrance keeps the last points clipped for the whole test.
  await mount(page, trend('line', { animation: { enter: { duration: 60_000 } } }), { interaction: 'select' });
  await expect(page.locator('#host svg.oc-animate')).toHaveCount(1);
  await clickNear(page, 'High', 0);
  expect(await seen(page)).toEqual({ marks: ['High'], selected: ['High'], deselected: 0, clicks: 1 });
});

test('resolves the same series in a scaled host', async ({ page }) => {
  await mount(page, trend('line'), { interaction: 'select', scale: 0.5 });
  await clickNear(page, 'High', 8);
  await clickNear(page, 'High', 12);
  expect(await seen(page)).toEqual({ marks: ['High'], selected: ['High'], deselected: 1, clicks: 2 });
});

test('leaves the click to an annotation drawn over a line', async ({ page }) => {
  await mount(page, trend('line', {
    annotations: [{ type: 'text', x: 3, y: 73, text: 'Note', offset: { dx: 0, dy: -4 } }],
  }), { interaction: 'select' });
  const box = (await page.locator('#host .oc-annotation-text text').first().boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  expect(await seen(page)).toEqual({ marks: [], selected: ['annotation'], deselected: 0, clicks: 1 });
});

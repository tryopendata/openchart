/** The reader overlay covers a trend, so hovering near a line must reach its mark (#265). */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, type Page, test } from '@playwright/test';

const moduleUrl = `/@fs${process.cwd()}/packages/vanilla/src/mount.ts`;
const fixture = '/?story=testing--selection-and-placement--selection-and-placement&mode=preview';

const trend = (mark: ChartSpec['mark'], extra: Partial<ChartSpec> = {}): ChartSpec => ({
  mark, animation: false,
  data: ['Low', 'High'].flatMap((s, i) =>
    [1, 2, 3, 4, 5].map((x) => ({ x, y: 10 + x + i * 60, s }))),
  encoding: {
    x: { field: 'x', type: 'quantitative' },
    y: { field: 'y', type: 'quantitative', scale: { domain: [0, 100] }, stack: null },
    color: { field: 's', type: 'nominal' },
  },
  ...extra,
});

/** Mount a chart that logs `enter <series>`, `leave` and `click <series>` to `window.log`. */
async function mount(page: Page, spec: ChartSpec, interaction: 'read' | 'select' = 'read', scale = 1) {
  await page.goto(fixture);
  await expect(page.locator('.oc-chart')).toBeVisible();
  await page.mouse.move(0, 0);
  await page.evaluate(async ({ url, spec, interaction, scale }) => {
    const { createChart } = await import(url);
    const host = document.createElement('div');
    host.id = 'host';
    host.style.cssText = `margin:60px;width:340px;height:320px;transform:scale(${scale});transform-origin:0 0`;
    document.body.replaceChildren(host);
    const log: string[] = [];
    const payloads: unknown[] = [];
    type Payload = { series?: string; datum: unknown; position: unknown };
    const note = (kind: string) => ({ series, datum, position }: Payload) => {
      log.push(`${kind} ${series}`);
      payloads.push({ series, datum, position });
    };
    const chart = createChart(host, spec, {
      interaction, autoResize: false,
      onMarkHover: note('enter'), onMarkClick: note('click'),
      onMarkLeave: () => { log.push('leave'); },
    });
    Object.assign(window, { log, payloads, chart });
  }, { url: moduleUrl, spec, interaction, scale });
}

const log = (page: Page) => page.evaluate(() => (window as unknown as { log: string[] }).log);

/** Screen position a number of pixels above a series' nth point, found from the layout. */
const near = (page: Page, series: string, above: number, index = 2) =>
  page.evaluate(({ series, above, index }) => {
    const { chart } = window as unknown as { chart: { layout: { marks: {
      seriesKey?: string; dataPoints?: { x: number; y: number }[] }[] } } };
    const mark = chart.layout.marks.find((m) => m.dataPoints && m.seriesKey === series)!;
    const svg = document.querySelector<SVGSVGElement>('#host svg.oc-chart')!;
    const { x, y } = mark.dataPoints![index];
    const screen = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()!);
    return [screen.x, screen.y - above] as const;
  }, { series, above, index });

async function moveNear(page: Page, series: string, above: number, index?: number) {
  await page.mouse.move(...(await near(page, series, above, index)));
}

for (const mark of ['line', 'area'] as const) {
  test(`enters a ${mark} once, crosses to the other and leaves`, async ({ page }) => {
    await mount(page, trend(mark));
    await moveNear(page, 'High', 0);
    await moveNear(page, 'High', 10);
    await moveNear(page, 'High', 4, 3);
    expect(await log(page)).toEqual(['enter High']);
    await moveNear(page, 'Low', 6);
    expect(await log(page)).toEqual(['enter High', 'leave', 'enter Low']);
    await moveNear(page, 'High', 0);
    await page.mouse.move(0, 0);
    expect(await log(page)).toEqual([
      'enter High', 'leave', 'enter Low', 'leave', 'enter High', 'leave',
    ]);
  });
}

test('leaves a line past its reach, and does not leave twice', async ({ page }) => {
  await mount(page, trend('line'));
  await moveNear(page, 'High', 4);
  // Between the two lines, out of reach of both.
  await moveNear(page, 'High', -70);
  await moveNear(page, 'High', -72);
  await page.mouse.move(0, 0);
  expect(await log(page)).toEqual(['enter High', 'leave']);
});

test('stays silent when the pointer crosses the plot away from every line', async ({ page }) => {
  await mount(page, trend('line'));
  await moveNear(page, 'High', -70);
  await page.mouse.move(0, 0);
  expect(await log(page)).toEqual([]);
});

test('gives a hover the payload a click gives', async ({ page }) => {
  await mount(page, trend('line'), 'read', 0.5);
  await moveNear(page, 'Low', 4);
  await page.mouse.down();
  await page.mouse.up();
  expect(await log(page)).toEqual(['enter Low', 'click Low']);
  const [hover, click] = await page.evaluate(
    () => (window as unknown as { payloads: unknown[] }).payloads);
  expect(hover).toEqual(click);
});

test('reaches a line in select mode and through its point markers', async ({ page }) => {
  await mount(page, trend({ type: 'line', point: true }), 'select');
  await moveNear(page, 'High', 12);
  await page.mouse.move(0, 0);
  const events = await log(page);
  expect(events).toEqual(['enter High', 'leave']);
});

test('leaves once when the chart is destroyed under the pointer', async ({ page }) => {
  await mount(page, trend('line'));
  await moveNear(page, 'High', 0);
  await page.evaluate(() => (window as unknown as { chart: { destroy(): void } }).chart.destroy());
  await page.mouse.move(0, 0);
  expect(await log(page)).toEqual(['enter High', 'leave']);
});

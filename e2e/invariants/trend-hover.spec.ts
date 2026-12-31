/** The reader overlay covers a trend, so hovering near a line must reach its mark (#265). */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, type Page, test } from '@playwright/test';
import type { ChartInstance, MountOptions } from '../../packages/vanilla/src/mount';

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
async function mount(
  page: Page,
  spec: ChartSpec,
  interaction: 'read' | 'select' = 'read',
  scale = 1,
  options: MountOptions = {},
  /** Opacity the host gives the marks while one is hovered. */
  hoverOpacity?: number,
) {
  await page.goto(fixture);
  await expect(page.locator('.oc-chart')).toBeVisible();
  await page.mouse.move(0, 0);
  await page.evaluate(async ({ url, spec, interaction, scale, options, hoverOpacity }) => {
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
    const mark = typeof spec.mark === 'string' ? { type: spec.mark } : spec.mark;
    const restyle = (opacity?: number) => {
      if (hoverOpacity) chart.update({ ...spec, mark: { ...mark, opacity } });
    };
    const chart = createChart(host, spec, {
      ...options, interaction, autoResize: false,
      onMarkHover: (event: Payload) => { note('enter')(event); restyle(hoverOpacity); },
      onMarkClick: note('click'),
      onMarkLeave: () => { log.push('leave'); restyle(1); },
    });
    Object.assign(window, { log, payloads, chart });
  }, { url: moduleUrl, spec, interaction, scale, options, hoverOpacity });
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

const three = [{ x: 1, y: 1, s: 'Low' }, { x: 5, y: 5, s: 'High' }, { x: 9, y: 9, s: 'Mid' }];
const plain = (mark: ChartSpec['mark'], type: 'nominal' | 'quantitative'): ChartSpec => ({
  mark, animation: false, data: three,
  encoding: {
    x: { field: 'x', type }, y: { field: 'y', type: 'quantitative' },
    color: { field: 's', type: 'nominal' },
  },
});
const charts: [string, ChartSpec, MountOptions][] = [
  ['line', trend('line'), {}],
  ['bar', plain('bar', 'nominal'), {}],
  ['SVG point', plain('point', 'quantitative'), {}],
  ['canvas point', plain('point', 'quantitative'), { renderer: 'canvas' }],
];

/** Screen position inside the "High" mark, found from the layout because canvas has no elements. */
const onHigh = (page: Page) => page.evaluate(() => {
  const { chart } = window as unknown as { chart: ChartInstance };
  const mark = chart.layout.marks.find((m) => m.seriesKey === 'High')!;
  const [x, y] = mark.type === 'line' ? [mark.dataPoints![2].x, mark.dataPoints![2].y]
    : mark.type === 'point' ? [mark.cx, mark.cy]
    : mark.type === 'rect' ? [mark.x + mark.width / 2, mark.y + mark.height / 2] : [NaN, NaN];
  const svg = document.querySelector<SVGSVGElement>('#host svg.oc-chart')!;
  const screen = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()!);
  return [screen.x, screen.y] as const;
});

/** Wait long enough for the browser to report new elements under a resting pointer. */
const rest = (page: Page) => page.waitForTimeout(150);

for (const [name, spec, options] of charts) {
  test(`stays on a ${name} through updates that keep it`, async ({ page }) => {
    await mount(page, spec, 'read', 1, options);
    const [x, y] = await onHigh(page);
    await page.mouse.move(x, y);
    await page.evaluate((spec) => {
      const { chart } = window as unknown as { chart: ChartInstance };
      chart.update({ ...spec, data: spec.data.map((row) => ({ ...row })) });
    }, spec);
    await rest(page);
    await page.mouse.move(x + 1, y);
    expect(await log(page)).toEqual(['enter High']);
    await page.mouse.move(0, 0);
    expect(await log(page)).toEqual(['enter High', 'leave']);
  });

  test(`leaves a ${name} that an update removes`, async ({ page }) => {
    await mount(page, spec, 'read', 1, options);
    await page.mouse.move(...(await onHigh(page)));
    await page.evaluate((spec) => {
      const { chart } = window as unknown as { chart: ChartInstance };
      chart.update({ ...spec, data: spec.data.filter((row) => row.s === 'Low') });
    }, spec);
    expect((await log(page)).slice(0, 2)).toEqual(['enter High', 'leave']);
    await page.mouse.move(0, 0);
    const events = await log(page);
    expect(events.filter((event) => event === 'enter High')).toHaveLength(1);
    expect(events.filter((event) => event === 'leave')).toHaveLength(events.length / 2);
  });

  test(`lets a host restyle a ${name} from its hover callbacks`, async ({ page }) => {
    await mount(page, spec, 'read', 1, options, 0.5);
    const [x, y] = await onHigh(page);
    await page.mouse.move(x, y);
    await rest(page);
    await page.mouse.move(x + 1, y);
    await rest(page);
    expect(await log(page)).toEqual(['enter High']);
    await page.mouse.move(0, 0);
    await rest(page);
    expect(await log(page)).toEqual(['enter High', 'leave']);
    await page.mouse.move(x, y);
    await rest(page);
    expect(await log(page)).toEqual(['enter High', 'leave', 'enter High']);
  });
}

/** Tab leaves a selectable chart that holds links or focusable legend entries (#261). */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, type Page, test } from '@playwright/test';

const moduleUrl = `/@fs${process.cwd()}/packages/vanilla/src/mount.ts`;
const fixture = '/?story=testing--selection-and-placement--selection-and-placement&mode=preview';

const bar: ChartSpec = {
  mark: 'bar', animation: false,
  data: [{ name: 'A', value: 3 }, { name: 'B', value: 5 }],
  encoding: { x: { field: 'value', type: 'quantitative' }, y: { field: 'name', type: 'nominal' } },
  chrome: { title: 'Keyboard exit' },
};
const line: ChartSpec = {
  mark: 'line', animation: false,
  data: ['A', 'B'].flatMap((s, i) => [{ x: 1, y: 10 + i * 20, s }, { x: 2, y: 20 + i * 20, s }]),
  encoding: {
    x: { field: 'x', type: 'ordinal' }, y: { field: 'y', type: 'quantitative' },
    color: { field: 's', type: 'nominal' },
  },
  legend: { position: 'top' },
  chrome: { title: 'Keyboard exit' },
};

async function mount(page: Page, spec: ChartSpec, interaction: 'select' | 'edit') {
  await page.goto(fixture);
  await expect(page.locator('.oc-chart')).toBeVisible();
  await page.evaluate(async ({ url, spec, interaction }) => {
    const { createChart } = await import(url);
    const before = document.createElement('button');
    before.id = 'before';
    const host = document.createElement('div');
    host.id = 'host';
    host.style.cssText = 'width:600px;height:400px';
    const after = document.createElement('button');
    after.id = 'after';
    document.body.replaceChildren(before, host, after);
    createChart(host, spec, { interaction, autoResize: false, onEdit() {}, onSelect() {} });
  }, { url: moduleUrl, spec, interaction });
}

/** Press a key until focus lands on `target`, and say how many presses it took, or null at the cap. */
async function pressesTo(page: Page, key: string, target: string) {
  for (let count = 1; count <= 25; count++) {
    await page.keyboard.press(key);
    if (await page.evaluate((id) => document.activeElement?.id === id, target)) return count;
  }
  return null;
}

for (const [name, spec] of [['bar', bar], ['line with a top legend', line]] as const) {
  for (const interaction of ['select', 'edit'] as const) {
    test(`Tab passes through a ${name} in ${interaction} mode`, async ({ page }) => {
      await mount(page, spec, interaction);
      await page.locator('#before').focus();
      // The host itself takes one stop in select mode, so the chart is one or two presses away.
      const chart = page.locator('#host svg.oc-chart');
      while (!(await chart.evaluate((svg) => svg === document.activeElement)))
        await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      // Tab on the chart itself still steps through its elements.
      await expect(page.locator('#host .oc-selection-overlay')).toHaveCount(1);
      expect(await pressesTo(page, 'Tab', 'after')).not.toBeNull();
    });

    test(`Shift+Tab leaves a ${name} backwards in ${interaction} mode`, async ({ page }) => {
      await mount(page, spec, interaction);
      await page.locator('#after').focus();
      expect(await pressesTo(page, 'Shift+Tab', 'before')).not.toBeNull();
    });
  }
}

for (const interaction of ['select', 'edit'] as const) {
  test(`Tab order through the legend and link in ${interaction} mode`, async ({ page }) => {
    await mount(page, line, interaction);
    const host = page.locator('#host');
    const first = host.getByRole('button', { name: /^A\b/ });
    const second = host.getByRole('button', { name: /^B\b/ });
    const link = host.getByRole('link');
    const after = page.locator('#after');
    await after.focus();
    for (const stop of [link, second, first]) {
      await page.keyboard.press('Shift+Tab');
      await expect(stop).toBeFocused();
    }
    for (const stop of [second, link, after]) {
      await page.keyboard.press('Tab');
      await expect(stop).toBeFocused();
    }
  });
}

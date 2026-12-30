import type { ChartSpec, EditTransaction, ElementRef } from '@opendata-ai/openchart-core';
import { expect, test } from '@playwright/test';
import type { ChartInstance, SelectOptions } from '../../packages/vanilla/src/mount';

const moduleUrl = `/@fs${process.cwd()}/packages/vanilla/src/mount.ts`;
const fixture = '/?story=testing--selection-and-placement--selection-and-placement&mode=preview';
const ref: ElementRef = { type: 'series', series: 'A' };
const selected = { ...ref, path: '/encoding/color' };

async function mount(page: import('@playwright/test').Page, interaction: 'select' | 'edit' = 'edit') {
  await page.goto(fixture);
  await expect(page.locator('.oc-chart')).toBeVisible();
  return page.evaluateHandle(async ({ url, interaction }) => {
    const { createChart } = await import(url);
    const input = document.createElement('input');
    input.id = 'other';
    input.style.position = 'fixed';
    const host = document.createElement('div');
    host.id = 'selection-host';
    host.style.cssText = 'width:600px;height:400px;margin-top:3000px;margin-bottom:1500px';
    document.body.replaceChildren(input, host);
    const spec: ChartSpec = {
      mark: 'line', animation: false,
      data: [{ x: 1, y: 10, s: 'A' }, { x: 2, y: 20, s: 'A' }],
      encoding: {
        x: { field: 'x', type: 'ordinal' },
        y: { field: 'y', type: 'quantitative' },
        color: { field: 's', type: 'nominal' },
      },
      chrome: { title: 'Selection focus' },
      annotations: [{ type: 'text', x: 1, y: 10, text: 'Note' }],
    };
    const events: ElementRef[] = [];
    const edits: EditTransaction[] = [];
    const chart: ChartInstance = createChart(host, spec, {
      interaction, autoResize: false, onEdit: (value: EditTransaction) => edits.push(value),
      onSelect: (value: ElementRef) => events.push(value),
    });
    window.scrollTo(0, 200);
    input.focus({ preventScroll: true });
    return { chart, spec, events, edits };
  }, { url: moduleUrl, interaction });
}

for (const [name, options, focus] of [
  ['omitted', undefined, true],
  ['undefined', undefined, true],
  ['empty', {}, true],
  ['true', { focus: true }, true],
  ['false', { focus: false }, false],
  ['string', { focus: 'no' }, true],
] as const) {
  test(`select with ${name} options preserves page scroll`, async ({ page }) => {
    const mounted = await mount(page);
    try {
      expect(await page.evaluate(() => window.scrollY)).toBe(200);
      await mounted.evaluate(({ chart }, { ref, options, omitted }) => {
        if (omitted) chart.select(ref);
        else chart.select(ref, options as SelectOptions | undefined);
      }, { ref, options, omitted: name === 'omitted' });
      await expect(page.locator('#selection-host [aria-live="polite"]')).toHaveText('Selected Series: A');
      expect(await mounted.evaluate(({ chart, events }) => ({
        scrollY: window.scrollY,
        active: document.activeElement?.id === 'other' ? 'input' : document.activeElement?.tagName,
        selected: chart.getSelectedElement(), events,
        outlined: !!document.querySelector('.oc-selection-overlay rect'),
        marked: document.querySelector('[data-selected="true"]')?.getAttribute('data-series'),
      }))).toEqual({ scrollY: 200, active: focus ? 'svg' : 'input', selected, events: [selected], outlined: true, marked: 'A' });
    } finally {
      await mounted.evaluate(({ chart }) => chart.destroy());
    }
  });
}

for (const action of ['update', 'setTheme', 'resize', 'replayEntrance', 'deferred drag'] as const) {
  test(`${action} restores selection without moving focus or scroll`, async ({ page }) => {
    const mounted = await mount(page);
    try {
      if (action === 'replayEntrance') {
        await mounted.evaluate(({ chart, spec }) => chart.update({ ...spec, animation: true }));
      }
      await mounted.evaluate(({ chart }, ref) => chart.select(ref, { focus: false }), ref);
      await page.locator('#other').focus();
      await page.evaluate(() => window.scrollTo(0, 200));
      const themeDuringDrag = await mounted.evaluate(({ chart, spec }, action) => {
        switch (action) {
          case 'update': chart.update({ ...spec, chrome: { title: 'Updated' } }); break;
          case 'setTheme': chart.setTheme({ darkMode: 'force' }); break;
          case 'resize': chart.resize(); break;
          case 'replayEntrance': chart.replayEntrance(); break;
          case 'deferred drag': {
            document.querySelector('.oc-annotation-text')!.dispatchEvent(
              new MouseEvent('mousedown', { bubbles: true, clientX: 100, clientY: 100 }),
            );
            document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 140, clientY: 130 }));
            (document.querySelector('#other') as HTMLInputElement).focus({ preventScroll: true });
            chart.setTheme({ darkMode: 'force' });
            const theme = document.querySelector('#selection-host svg.oc-chart')!.getAttribute('data-theme');
            document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 140, clientY: 130 }));
            return theme;
          }
        }
      }, action);
      if (action === 'deferred drag') {
        expect(await mounted.evaluate(({ edits }) => edits)).toEqual([{
          ops: [
            { op: 'set', path: '/annotations/0/anchor', value: expect.any(String), expect: { type: 'text', text: 'Note' } },
            { op: 'set', path: '/annotations/0/offset', value: { dx: expect.any(Number), dy: expect.any(Number) }, expect: { type: 'text', text: 'Note' } },
            { op: 'set', path: '/annotations/0/responsive', value: false, expect: { type: 'text', text: 'Note' } },
          ],
        }]);
        expect(themeDuringDrag).toBe('light');
        await expect(page.locator('#selection-host svg.oc-chart')).toHaveAttribute('data-theme', 'dark');
      }
      expect(await mounted.evaluate(({ chart, events }) => ({
        scrollY: window.scrollY, active: document.activeElement?.id,
        selected: chart.getSelectedElement(), events,
        outlined: !!document.querySelector('.oc-selection-overlay rect'),
        marked: document.querySelector('[data-selected="true"]')?.getAttribute('data-series'),
      }))).toEqual({ scrollY: 200, active: 'other', selected, events: [selected], outlined: true, marked: 'A' });
    } finally {
      await mounted.evaluate(({ chart }) => chart.destroy());
    }
  });
}

test('click and Tab selection still focus the SVG', async ({ page }) => {
  const mounted = await mount(page);
  try {
    await page.locator('.oc-title').click();
    await expect(page.locator('#selection-host svg.oc-chart')).toBeFocused();
    expect(await mounted.evaluate(({ chart, events }) => ({ selected: chart.getSelectedElement(), events })))
      .toEqual({ selected: { type: 'chrome', key: 'title', path: '/chrome/title' }, events: [{ type: 'chrome', key: 'title', path: '/chrome/title' }] });
    await page.keyboard.press('Tab');
    await expect(page.locator('#selection-host svg.oc-chart')).toBeFocused();
    expect(await mounted.evaluate(({ chart, events }) => ({ selected: chart.getSelectedElement(), events })))
      .toEqual({ selected: { type: 'annotation', index: 0, path: '/annotations/0' }, events: [{ type: 'chrome', key: 'title', path: '/chrome/title' }, { type: 'annotation', index: 0, path: '/annotations/0' }] });
  } finally {
    await mounted.evaluate(({ chart }) => chart.destroy());
  }
});

for (const mode of ['select', 'edit'] as const) {
  test(`Tab leaves the ${mode} chart through its legend and attribution link`, async ({ page }) => {
    const mounted = await mount(page, mode);
    try {
      await page.evaluate(() => document.body.append(document.createElement('button')));
      const svg = page.locator('#selection-host svg.oc-chart');
      const legend = svg.locator('.oc-legend-entry');
      const link = svg.locator('a.oc-chrome-ref');
      await page.keyboard.press('Tab');
      if (mode === 'select') {
        await expect(page.locator('#selection-host')).toBeFocused();
        await page.keyboard.press('Tab');
      }
      await expect(svg).toBeFocused();
      for (const path of ['/chrome/title', '/annotations/0', '/legend', '/encoding/x/axis', '/encoding/y/axis']) {
        await page.keyboard.press('Tab');
        expect(await mounted.evaluate(({ chart }) => chart.getSelectedElement()?.path)).toBe(path);
      }
      await page.keyboard.press('Tab');
      await expect(legend).toBeFocused();
      expect(await mounted.evaluate(({ chart }) => chart.getSelectedElement())).toBeNull();
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.locator('body > button')).toBeFocused();

      const stops = [link, legend, svg];
      if (mode === 'select') stops.push(page.locator('#selection-host'));
      for (const stop of [...stops, page.locator('#other')]) {
        await page.keyboard.press('Shift+Tab');
        await expect(stop).toBeFocused();
      }
    } finally {
      await mounted.evaluate(({ chart }) => chart.destroy());
    }
  });
}

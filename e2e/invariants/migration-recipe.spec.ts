/** Exercise the CSS a publisher copies from the guide against a live chart. */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { ChartSpec } from '../../packages/core/src';
import type * as Vanilla from '../../packages/vanilla/src';

const guide = readFileSync('docs/migrating-v10.md', 'utf8');
const recipe = guide.match(/```css\n(@layer openchart-compat[^\x60]*)```/)?.[1];

for (const mode of ['light', 'dark'] as const) {
  test(`v9 CSS defaults yield to authored changes and can be removed in ${mode} mode`, async ({ page }) => {
    await page.goto('/?story=testing--fixtures--theme-chrome&mode=preview');
    await page.waitForSelector('[data-theme-chart] svg.oc-chart');
    await page.addStyleTag({ content: recipe! });
    const result = await page.evaluate(async ({ url, mode }) => {
      const { createChart }: typeof Vanilla = await import(url);
      const section = document.createElement('section');
      section.dataset.mode = mode;
      const div = document.createElement('div');
      div.style.width = '680px';
      section.append(div);
      document.body.append(section);
      const spec: ChartSpec = {
        mark: 'bar', chrome: { title: 'Passenger trips' }, animation: false,
        data: [{ town: 'Brookton', trips: 6 }],
        encoding: { x: { field: 'trips', type: 'quantitative' }, y: { field: 'town', type: 'nominal' } },
      };
      const chart = createChart(div, spec, { autoResize: false, darkMode: mode === 'dark' ? 'force' : 'off' });
      function read() {
        const style = getComputedStyle(div.querySelector('.oc-title')!);
        const { colors, fonts } = chart.layout.theme;
        return {
          size: style.fontSize, weight: style.fontWeight, family: style.fontFamily,
          stroke: colors.categorical[0], fill: colors.categoricalFill[0],
          painted: Array.from(div.querySelectorAll('[data-mark="bar"]'), (bar) => bar.getAttribute('fill')),
          ticks: fonts.sizes.axisTick,
        };
      }
      const original = read();
      section.className = 'oc-v9';
      chart.refreshTheme();
      const restored = read();
      section.style.setProperty('--oc-series-1-fill', '#555555');
      chart.refreshTheme();
      const publisher = read();
      chart.update({ ...spec, theme: { colors: ['#123456'], fonts: { sizes: { title: 30 } } } });
      const authored = read();
      chart.update(spec);
      section.className = '';
      section.style.removeProperty('--oc-series-1-fill');
      chart.refreshTheme();
      const removed = read();
      chart.destroy();
      section.remove();
      return { original, restored, publisher, authored, removed };
    }, { url: '/@fs' + process.cwd() + '/packages/vanilla/src/index.ts', mode });
    const fill = mode === 'dark' ? '#72cedc' : '#1390a0';
    expect(result.restored).toEqual({
      size: '26px', weight: '600', family: expect.stringContaining('Inter Variable'), ticks: 12,
      stroke: mode === 'dark' ? '#22d3ee' : '#0a879e', fill, painted: [fill],
    });
    expect(result.publisher).toEqual({ ...result.restored, fill: '#555555', painted: ['#555555'] });
    expect(result.authored).toEqual({
      ...result.restored, size: '30px', stroke: '#123456', fill: '#123456', painted: ['#123456'],
    });
    expect(result.removed).toEqual(result.original);
  });
}

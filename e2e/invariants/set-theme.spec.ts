import { expect, test } from '@playwright/test';
import type { ChartSpec } from '../../packages/core/src';
import type * as Vanilla from '../../packages/vanilla/src';

test('theme changes retain the chart SVG without starting animations', async ({ page }) => {
  await page.goto('/?story=testing--fixtures--theme-chrome&mode=preview');
  const moduleUrl = `/@fs${process.cwd()}/packages/vanilla/src/index.ts`;
  const mount = await page.evaluateHandle(async (url) => {
    const { createChart } = await import(/* @vite-ignore */ url);
    const host = document.createElement('div');
    host.id = 'theme-invariant';
    host.style.width = '600px';
    host.style.position = 'fixed';
    host.style.top = '0';
    document.body.append(host);
    const chart = createChart(
      host,
      {
        mark: 'bar',
        animation: true,
        data: [
          { x: 'A', y: 2 },
          { x: 'B', y: 3 },
        ],
        encoding: {
          x: { field: 'x', type: 'nominal' },
          y: { field: 'y', type: 'quantitative' },
        },
      },
      { autoResize: false },
    );
    return { host, chart };
  }, moduleUrl);
  await page.waitForFunction(() => {
    const svg = document.querySelector('#theme-invariant svg.oc-chart');
    return svg && !svg.classList.contains('oc-animate');
  });
  const result = await mount.evaluate(async ({ host, chart }) => {
    const svg = host.querySelector('svg.oc-chart');
    const before = host.querySelectorAll('.oc-mark').length;
    let starts = 0;
    host.addEventListener('animationstart', () => starts++);
    chart.setTheme({ darkMode: 'force' });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    const result = {
      before,
      same: svg === host.querySelector('svg.oc-chart'),
      marks: host.querySelectorAll('.oc-mark').length,
      starts,
      dark: host.classList.contains('oc-dark'),
    };
    chart.destroy();
    host.remove();
    return result;
  });
  expect(result.before).toBeGreaterThan(0);
  expect(result).toEqual({
    before: result.before,
    same: true,
    marks: result.before,
    starts: 0,
    dark: true,
  });
});

test('a fixed-height chart host with a smaller minimum stays filled on re-render', async ({
  page,
}) => {
  await page.goto('/?story=testing--fixtures--theme-chrome&mode=preview');
  const moduleUrl = `/@fs${process.cwd()}/packages/vanilla/src/index.ts`;
  const sizes = await page.evaluate(async (url) => {
    const { createChart }: typeof Vanilla = await import(url);
    const host = document.createElement('div');
    host.style.cssText = 'width:340px;height:500px;min-height:300px;position:fixed;top:0';
    document.body.append(host);
    const spec: ChartSpec = {
      mark: 'bar',
      animation: false,
      data: [{ x: 'A', y: 2 }],
      encoding: {
        x: { field: 'x', type: 'nominal' },
        y: { field: 'y', type: 'quantitative' },
      },
    };
    const chart = createChart(host, spec, { autoResize: false });
    const size = () => {
      const svg = host.querySelector('svg.oc-chart');
      if (!svg) throw new Error('Chart did not render');
      const { width, height } = svg.getBoundingClientRect();
      return { width, height };
    };

    const mounted = size();
    chart.setTheme({ darkMode: 'force' });
    const themed = size();
    chart.update({ ...spec, data: [{ x: 'A', y: 3 }] });
    const updated = size();
    host.style.width = '320px';
    chart.resize();
    const resized = size();
    chart.destroy();
    host.remove();
    return { mounted, themed, updated, resized };
  }, moduleUrl);

  expect(sizes).toEqual({
    mounted: { width: 340, height: 500 },
    themed: { width: 340, height: 500 },
    updated: { width: 340, height: 500 },
    resized: { width: 320, height: 500 },
  });
});

test('the theme fixture toggles chart, table and map hosts in place', async ({ page }) => {
  await page.goto('/?story=testing--fixtures--theme-chrome&mode=preview');
  const chart = page.locator('[data-theme-chart="top-left"]');
  const table = page.locator('.oc-table-wrapper').locator('..');
  const map = page.locator('.oc-map-root');
  await expect(chart.locator('svg.oc-chart')).toBeVisible();
  await expect(table.locator('.oc-table-wrapper')).toBeVisible();
  await expect(map.locator('svg.oc-map')).toBeVisible();
  const chartHost = await chart.elementHandle();
  const chartSvg = await chart.locator('svg.oc-chart').elementHandle();
  const tableHost = await table.elementHandle();
  const mapHost = await map.elementHandle();
  if (!chartHost || !chartSvg || !tableHost || !mapHost) throw new Error('Fixture did not mount');

  for (const dark of [true, false]) {
    await page.getByRole('button', { name: 'Toggle dark' }).click();
    for (const host of [chart, table, map]) {
      if (dark) await expect(host).toHaveClass(/\boc-dark\b/);
      else await expect(host).not.toHaveClass(/\boc-dark\b/);
    }
    expect(
      await chartHost.evaluate((el) => el === document.querySelector('[data-theme-chart="top-left"]')),
    ).toBe(true);
    expect(
      await chartSvg.evaluate(
        (el) => el === document.querySelector('[data-theme-chart="top-left"] svg.oc-chart'),
      ),
    ).toBe(true);
    expect(
      await tableHost.evaluate(
        (el) => el === document.querySelector('.oc-table-wrapper')?.parentElement,
      ),
    ).toBe(true);
    expect(await mapHost.evaluate((el) => el === document.querySelector('.oc-map-root'))).toBe(
      true,
    );
  }
});

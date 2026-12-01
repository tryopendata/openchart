import { expect, test } from '@playwright/test';

test('theme changes retain the chart SVG without starting animations', async ({ page }) => {
  await page.goto('/?story=testing--fixtures--theme-chrome&mode=preview');
  const moduleUrl = `/@fs${process.cwd()}/packages/vanilla/src/index.ts`;
  const result = await page.evaluate(async (url) => {
    const { createChart } = await import(/* @vite-ignore */ url);
    const host = document.createElement('div');
    host.style.width = '600px';
    host.style.position = 'fixed';
    host.style.top = '0';
    document.body.append(host);
    const chart = createChart(
      host,
      {
        mark: 'bar',
        animation: true,
        data: [{ x: 'A', y: 2 }, { x: 'B', y: 3 }],
        encoding: {
          x: { field: 'x', type: 'nominal' },
          y: { field: 'y', type: 'quantitative' },
        },
      },
      { autoResize: false },
    );
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await Promise.allSettled(host.getAnimations({ subtree: true }).map((animation) => animation.finished));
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
  }, moduleUrl);
  expect(result.before).toBeGreaterThan(0);
  expect(result).toEqual({ before: result.before, same: true, marks: result.before, starts: 0, dark: true });
});

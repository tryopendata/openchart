import path from 'node:path';
import { expect, test } from '@playwright/test';

const fromWorkspace = (file: string) => `/@fs${path.resolve(__dirname, '../..', file)}`;

for (const when of ['loaded after registration', 'registered after loading']) {
  test(`remeasures a publisher fallback face ${when}`, async ({ page }) => {
    await page.route('**/__late-face', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><main></main>' }),
    );
    await page.goto('/__late-face');
    const wraps = await page.evaluate(async ({ when, mount, font }) => {
      const { createChart } = await import(mount);
      const spec = {
        mark: 'line',
        animation: false,
        data: [{ year: '2020', sales: 10 }, { year: '2021', sales: 14 }],
        encoding: { x: { field: 'year', type: 'ordinal' }, y: { field: 'sales', type: 'quantitative' } },
        chrome: { title: 'Illinois mills fill initial limits in Illinois' },
        theme: { chrome: { title: { fontFamily: '"Absent", "Late Face", monospace', fontSize: 26 } } },
      };
      function draw() {
        const host = document.createElement('div');
        document.querySelector('main')!.append(host);
        Object.assign(host.style, { width: '370px', height: '420px' });
        const chart = createChart(host, spec, { autoResize: false });
        return { chart, lines: () => [...host.querySelectorAll('.oc-title tspan')].map(t => t.textContent) };
      }
      const live = draw();
      const before = live.lines();
      const face = new FontFace('Late Face', `url("${font}")`, { weight: '100 900' });
      if (when === 'registered after loading') {
        document.fonts.add(await face.load());
        live.chart.refreshTheme();
      } else {
        document.fonts.add(face);
        await face.load();
        await document.fonts.ready;
        // The shared subscriber delivers the font signal at the next paint.
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }
      const control = draw();
      const result = { before, after: live.lines(), loaded: control.lines() };
      live.chart.destroy();
      control.chart.destroy();
      return result;
    }, {
      when,
      mount: fromWorkspace('packages/vanilla/src/mount.ts'),
      font: fromWorkspace('packages/vanilla/src/__test-fixtures__/static-png/InterVariable.woff2'),
    });
    expect(wraps.loaded.join(' ')).toBe('Illinois mills fill initial limits in Illinois');
    expect(wraps.before).not.toEqual(wraps.loaded);
    expect(wraps.after).toEqual(wraps.loaded);
  });
}

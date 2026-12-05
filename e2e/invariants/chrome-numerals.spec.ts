import path from 'node:path';
import { expect, test } from '@playwright/test';

const fromWorkspace = (file: string) => `/@fs${path.resolve(__dirname, '../..', file)}`;

test('Inter chrome is proportional and negative axis ticks stay tabular', async ({ page }) => {
  await page.route('**/__chrome-numerals', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><div id="chart"></div>' }),
  );
  await page.goto('/__chrome-numerals');
  await page.addStyleTag({ url: fromWorkspace('packages/core/src/styles/index.css') });
  const metrics = await page.evaluate(
    async ({ font, mount, staticModule }) => {
      const { createChart } = await import(mount);
      const { renderStaticSVG } = await import(staticModule);
      const data = await (await fetch(font)).arrayBuffer();
      const family = 'Inter Numerals Fixture';
      const face = new FontFace(family, data, { weight: '100 900' });
      document.fonts.add(await face.load());

      const spec = {
        mark: 'line',
        animation: false,
        data: [{ x: '-12', y: 1 }, { x: '12', y: 2 }],
        encoding: { x: { field: 'x', type: 'ordinal' }, y: { field: 'y', type: 'quantitative' } },
        chrome: { title: 'Year-over-year e-mail' },
        theme: { fonts: { family }, chrome: { title: { fontSize: 23 } } },
      };
      const host = document.querySelector<HTMLElement>('#chart')!;
      Object.assign(host.style, { width: '400px', height: '200px' });
      const chart = createChart(host, spec, { autoResize: false });
      const measure = (root: ParentNode) => {
        const title = root.querySelector<SVGTextElement>('.oc-title')!;
        const tick = root.querySelector<SVGTextElement>('.oc-axis-tick[data-tick-key="-12"]')!;
        const css = title.ownerDocument.defaultView!;
        const titleStyle = css.getComputedStyle(title);
        const reference = title.cloneNode(true) as SVGTextElement;
        title.after(reference);
        reference.style.fontVariantNumeric = 'normal';
        const proportionalAdvance = reference.getComputedTextLength();
        reference.style.fontVariantNumeric = 'tabular-nums';
        const tabularAdvance = reference.getComputedTextLength();
        reference.remove();
        return {
          titleVariant: titleStyle.fontVariantNumeric,
          tickVariant: css.getComputedStyle(tick).fontVariantNumeric,
          titleAdvance: title.getComputedTextLength(),
          proportionalAdvance,
          tabularAdvance,
        };
      };
      try {
        const browserExport = await chart.export('svg-with-fonts', { embedFonts: false });
        const staticSvg = renderStaticSVG(spec, { width: 400, height: 200 });
        const live = measure(host);
        const frame = document.createElement('iframe');
        document.body.appendChild(frame);
        const isolated = frame.contentDocument!;
        isolated.fonts.add(face);
        isolated.body.innerHTML = browserExport;
        const exported = measure(isolated);
        isolated.body.innerHTML = staticSvg;
        const standalone = measure(isolated);
        frame.remove();
        return { live, exported, standalone };
      } finally {
        chart.destroy();
      }
    },
    {
      font: fromWorkspace('packages/vanilla/src/__test-fixtures__/static-png/InterVariable.woff2'),
      mount: fromWorkspace('packages/vanilla/src/mount.ts'),
      staticModule: fromWorkspace('packages/vanilla/src/static.ts'),
    },
  );

  for (const [
    path,
    { titleVariant, tickVariant, titleAdvance, proportionalAdvance, tabularAdvance },
  ] of Object.entries(metrics)) {
    expect(titleVariant, path).toBe('normal');
    expect(tickVariant, path).toBe('tabular-nums');
    expect(Math.abs(titleAdvance - proportionalAdvance), path).toBeLessThan(1);
    expect(tabularAdvance - proportionalAdvance, path).toBeGreaterThan(8);
  }
});

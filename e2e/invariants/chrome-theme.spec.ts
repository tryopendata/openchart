import path from 'node:path';
import { expect, test } from '@playwright/test';

const mount = `/@fs${path.resolve(__dirname, '../../packages/vanilla/src/mount.ts')}`;

for (const width of [330, 360, 680]) for (const tick of [12, 14]) {
  test(`theme chrome stays within ${width}px with ${tick}px ticks`, async ({ page }) => {
    await page.goto('/?mode=preview&story=testing--fixtures--theme-chrome');
    await page.waitForSelector('[data-theme-chart] svg.oc-chart');
    await page.evaluate(async ({ mount, width, tick }) => {
      const { createChart } = await import(mount);
      const hosts = [...document.querySelectorAll<HTMLElement>('[data-theme-chart]')];
      const src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30"><rect width="90" height="30"/></svg>')}`;
      for (const original of hosts) {
        const host = document.createElement('div');
        host.dataset.themeChart = original.dataset.themeChart;
        host.style.height = '400px';
        original.replaceWith(host);
        host.style.width = `${width}px`;
        createChart(host, {
          mark: 'line', animation: false,
          data: [{ x: 1, y: 2 }, { x: 2, y: 3 }],
          encoding: { x: { field: 'x', type: 'ordinal' }, y: { field: 'y', type: 'quantitative' } },
          chrome: { title: 'Employment rose through spring', source: 'BLS' },
          theme: { spacing: { chromeGap: 6 }, fonts: { sizes: { axisTick: tick } }, chrome: { title: { fontFamily: 'Georgia, serif', textAlign: 'center' }, source: { textAlign: 'right', prefix: 'Source: ' } }, logo: { src, height: 24, position: host.dataset.themeChart, alt: 'Publisher' } },
        }, { autoResize: false });
      }
      await document.fonts.ready;
    }, { mount, width, tick });
    const results = await page.evaluate(() => [...document.querySelectorAll<SVGSVGElement>('[data-theme-chart] svg.oc-chart')].map((svg) => {
      const root = svg.getBoundingClientRect();
      const box = (el: Element) => { const r = el.getBoundingClientRect(); return { left: r.left - root.left, right: r.right - root.left, top: r.top - root.top, bottom: r.bottom - root.top }; };
      const texts = [...svg.querySelectorAll('.oc-chrome text, .oc-chrome-ref text')].map(box);
      const image = svg.querySelector('.oc-chrome-logo');
      const title = svg.querySelector('.oc-title');
      const source = svg.querySelector('.oc-source');
      const clip = svg.querySelector('clipPath[id*="oc-clip"] rect');
      return { position: svg.closest<HTMLElement>('[data-theme-chart]')?.dataset.themeChart, width: root.width, height: root.height, texts, image: image && box(image), title: title && box(title), titleLines: title?.querySelectorAll('tspan').length, source: source && box(source), marks: [...svg.querySelectorAll('.oc-mark')].map(box), plotTop: clip ? Number(clip.getAttribute('y')) + 2 : null };
    }));
    expect(results).toHaveLength(4);
    const rightLogo = results.find((result) => result.position === 'top-right')?.image;
    expect(rightLogo).not.toBeNull();
    expect(rightLogo).toBeDefined();
    const pad = width - rightLogo!.right;
    if (width === 330) expect(results.some((result) => result.titleLines === 2)).toBe(true);
    for (const result of results) {
      expect(result.image).not.toBeNull();
      expect(result.title).not.toBeNull();
      expect(result.source).not.toBeNull();
      for (const b of [...result.texts, result.image!]) {
        expect(b.left).toBeGreaterThanOrEqual(-1);
        expect(b.right).toBeLessThanOrEqual(result.width + 1);
        expect(b.top).toBeGreaterThanOrEqual(-1);
        expect(b.bottom).toBeLessThanOrEqual(result.height + 1);
      }
      const besideTopRight = result.position === 'top-right' && result.image!.bottom > result.title!.top;
      const regionCenter = (result.width - (besideTopRight ? result.image!.right - result.image!.left + 6 : 0)) / 2;
      expect(Math.abs((result.title!.left + result.title!.right) / 2 - regionCenter)).toBeLessThanOrEqual(1);
      expect(result.source!.right).toBeLessThanOrEqual(result.width - pad);
      const a = result.image!;
      for (const b of [...result.texts, ...result.marks]) expect(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom).toBe(true);
      if (width === 330) {
        expect(result.plotTop).not.toBeNull();
        expect(result.title!.bottom).toBeLessThan(result.plotTop!);
      }
    }
  });
}

test('table SVG and PNG exports retain the logo without fetching it', async ({ page }) => {
  await page.goto('/?mode=preview&story=testing--fixtures--theme-chrome');
  const tableMount = `/@fs${path.resolve(__dirname, '../../packages/vanilla/src/table-mount.ts')}`;
  const result = await page.evaluate(async (modulePath) => {
    const { createTable } = await import(modulePath);
    const src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10"/></svg>')}`;
    const host = document.createElement('div');
    host.style.width = '400px';
    document.body.appendChild(host);
    const table = createTable(host, { type: 'table', data: [{ name: 'A' }], columns: [{ key: 'name' }], theme: { logo: { src, width: 20, height: 10, alt: 'Publisher' } } }, { autoResize: false });
    const originalFetch = window.fetch;
    const urls: string[] = [];
    window.fetch = (...args) => { urls.push(String(args[0])); return originalFetch(...args); };
    try {
      const svg = await table.export('svg', { embedFonts: false });
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      const images = [...doc.querySelectorAll('image.oc-chrome-logo')].map((image) => [image.getAttribute('href'), image.querySelector('title')?.textContent]);
      const png = await table.export('png', { embedFonts: false });
      return { src, images, urls, type: png.type, size: png.size };
    } finally { window.fetch = originalFetch; table.destroy(); host.remove(); }
  }, tableMount);
  expect(result.images).toEqual([[result.src, 'Publisher']]);
  expect(result.urls).toEqual([]);
  expect(result.type).toBe('image/png');
  expect(result.size).toBeGreaterThan(0);
});

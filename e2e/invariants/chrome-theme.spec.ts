import path from 'node:path';
import { expect, test } from '@playwright/test';
import { DEFAULT_THEME } from '../../packages/core/src/theme/defaults';
import { scalePadding } from '../../packages/engine/src/layout/shared';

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
          theme: { spacing: { chromeGap: 6 }, fonts: { sizes: { axisTick: tick } }, chrome: { title: { fontFamily: 'Georgia, serif', align: 'center' }, source: { align: 'right', prefix: 'Source: ' } }, logo: { src, height: 24, position: host.dataset.themeChart, alt: 'Publisher' } },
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
    const pad = scalePadding(DEFAULT_THEME.spacing.padding, width, 400);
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
      expect(Math.abs(result.source!.right - (result.width - pad))).toBeLessThanOrEqual(1);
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

for (const width of [330, 360, 680]) {
  test(`table and graph top logos clear headings and legend at ${width}px`, async ({ page }) => {
    await page.goto('/?mode=preview&story=testing--fixtures--theme-chrome');
    const modules = { table: `/@fs${path.resolve(__dirname, '../../packages/vanilla/src/table-mount.ts')}`, graph: `/@fs${path.resolve(__dirname, '../../packages/vanilla/src/graph-mount.ts')}` };
    const results = await page.evaluate(async ({ modules, width }) => {
      const { createTable } = await import(modules.table); const { createGraph } = await import(modules.graph);
      const src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="20"><rect width="60" height="20"/></svg>')}`;
      const theme = { chrome: { title: { align: 'center', fontFamily: 'Georgia, serif' }, subtitle: { align: 'center' } }, logo: { src, height: 20, position: 'top-right' } };
      const host = () => { const div = document.createElement('div'); div.style.width = `${width}px`; div.style.height = '400px'; document.body.appendChild(div); return div; };
      const th = host(), gh = host();
      const table = createTable(th, { type: 'table', data: [{ name: 'A' }], columns: [{ key: 'name' }], chrome: { title: 'A centred heading', subtitle: 'Supporting context' }, theme }, { autoResize: false });
      const graph = createGraph(gh, { type: 'graph', nodes: [{ id: 'a', group: 'One' }, { id: 'b', group: 'Two' }], edges: [{ source: 'a', target: 'b' }], encoding: { nodeColor: { field: 'group', type: 'nominal' } }, chrome: { title: 'A centred heading', subtitle: 'Supporting context' }, theme }, { autoResize: false });
      try {
        await document.fonts.ready;
        const measure = (el: Element | null) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
        return [th, gh].map((h) => ({ root: measure(h), title: measure(h.querySelector('.oc-table-title, .oc-graph-chrome .oc-title')), subtitle: measure(h.querySelector('.oc-table-subtitle, .oc-graph-chrome .oc-subtitle')), logo: measure(h.querySelector('.oc-chrome-logo')), legend: measure(h.querySelector('.oc-graph-legend')) }));
      } finally { table.destroy(); graph.destroy(); th.remove(); gh.remove(); }
    }, { modules, width });
    expect(results).toHaveLength(2);
    const overlaps = (a: NonNullable<typeof results[number]['logo']>, b: NonNullable<typeof results[number]['logo']>) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    for (const [index, result] of results.entries()) {
      expect(result.root).not.toBeNull(); expect(result.title).not.toBeNull(); expect(result.subtitle).not.toBeNull(); expect(result.logo).not.toBeNull();
      const { root, title, subtitle, logo, legend } = result;
      const center = root!.left + (width - (logo!.right - logo!.left) - 6) / 2;
      expect(Math.abs((title!.left + title!.right) / 2 - center)).toBeLessThanOrEqual(1);
      expect(subtitle!.top).toBeGreaterThanOrEqual(title!.bottom - 1);
      expect(overlaps(logo!, title!)).toBe(false); expect(overlaps(logo!, subtitle!)).toBe(false);
      if (index === 1) { expect(legend).not.toBeNull(); expect(overlaps(logo!, legend!)).toBe(false); expect(overlaps(title!, legend!)).toBe(false); expect(overlaps(subtitle!, legend!)).toBe(false); }
    }
  });
}

test('chart PNG export does not fetch a data logo', async ({ page }) => {
  await page.goto('/?mode=preview&story=testing--fixtures--theme-chrome');
  const result = await page.evaluate(async (modulePath) => {
    const { createChart } = await import(modulePath);
    const host = document.createElement('div'); host.style.width = '600px'; host.style.height = '400px'; document.body.appendChild(host);
    const src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10"/></svg>')}`;
    const chart = createChart(host, { mark: 'bar', animation: false, data: [{ x: 'A', y: 1 }], encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } }, chrome: { title: 'A chart' }, theme: { logo: { src, height: 10 } } }, { autoResize: false });
    const original = window.fetch; const urls: string[] = []; window.fetch = (...args) => { urls.push(String(args[0])); return original(...args); };
    try { const svg = new DOMParser().parseFromString(chart.export('svg'), 'image/svg+xml'); const image = svg.querySelector('image.oc-chrome-logo')?.getAttribute('href'); const png = await chart.export('png', { embedFonts: false }); return { image, src, urls, type: png.type, size: png.size }; }
    finally { window.fetch = original; chart.destroy(); host.remove(); }
  }, mount);
  expect(result.image).toBe(result.src); expect(result.urls).toEqual([]); expect(result.type).toBe('image/png'); expect(result.size).toBeGreaterThan(0);
});

test('chrome measurement uses the authored title family and host subtitle family', async ({ page }) => {
  await page.goto('/?mode=preview&story=testing--fixtures--theme-chrome');
  const result = await page.evaluate(async (modulePath) => {
    const { createChart } = await import(modulePath);
    const records: Array<[string, string]> = []; const original = CanvasRenderingContext2D.prototype.measureText;
    CanvasRenderingContext2D.prototype.measureText = function (text: string) { if (text === 'Theme headline' || text === 'Host subtitle') records.push([text, this.font]); return original.call(this, text); };
    // Tracking and proportional numerals require shaping in the owning SVG document.
    const length = SVGTextContentElement.prototype.getComputedTextLength;
    SVGTextContentElement.prototype.getComputedTextLength = function () {
      if (this.textContent === 'Theme headline' || this.textContent === 'Host subtitle') {
        const style = getComputedStyle(this);
        const weight = style.fontWeight === '400' ? '' : style.fontWeight + ' ';
        records.push([this.textContent, weight + style.fontSize + ' ' + style.fontFamily]);
      }
      return length.call(this);
    };
    const host = document.createElement('div'); host.style.width = '600px'; host.style.height = '400px'; host.style.setProperty('--oc-font-family', 'HostFont'); document.body.appendChild(host);
    const chart = createChart(host, { mark: 'bar', animation: false, data: [{ x: 'A', y: 1 }], encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } }, chrome: { title: 'Theme headline', subtitle: 'Host subtitle' }, theme: { chrome: { title: { fontFamily: 'HeadlineFont' } } } }, { autoResize: false });
    try { return { records, title: host.querySelector<SVGElement>('.oc-title')?.style.fontFamily, subtitle: host.querySelector<SVGElement>('.oc-subtitle')?.style.fontFamily }; }
    finally { chart.destroy(); host.remove(); CanvasRenderingContext2D.prototype.measureText = original; SVGTextContentElement.prototype.getComputedTextLength = length; }
  }, mount);
  const title = result.records.filter(([text]) => text === 'Theme headline'); const subtitle = result.records.filter(([text]) => text === 'Host subtitle');
  expect(title.length).toBeGreaterThan(0); expect(subtitle.length).toBeGreaterThan(0);
  expect([...new Set(title.map(([, font]) => font))]).toEqual(['600 26px HeadlineFont']);
  expect([...new Set(subtitle.map(([, font]) => font))]).toEqual(['14px HostFont']);
  expect(result.title).toBe('HeadlineFont');
});

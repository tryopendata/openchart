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

test('the live measurer follows loaded faces, numeric variants and tracking', async ({ page }) => {
  await page.route('**/__metrics', route => route.fulfill({contentType:'text/html', body:'<!doctype html><body><svg></svg></body>'}));
  await page.goto('/__metrics');
  const measured=await page.evaluate(async({moduleURL,fontURL})=>{
    const {createMeasureText}:typeof import('../../packages/vanilla/src/measure-text')=await import(moduleURL);
    const family='Publisher Metrics';
    const measure=createMeasureText(family);
    const early=measure('111111',24,700,undefined,'tabular-nums').width;
    const font=new FontFace(family,await (await fetch(fontURL)).arrayBuffer(),{weight:'100 900'});
    document.fonts.add(await font.load());
    const svg = document.querySelector('svg')!;
    const rows = [
      ['111111',700,'tabular-nums',0], ['888888',700,'tabular-nums',0],
      ['111111',700,'normal',0], ['AV 18',400,'normal',-0.6],
      ['A\u0301V 18',400,'normal',-0.6], ['office',700,'normal',2],
      ['office',700,'normal',-1], ['office',400,'normal',-1],
      ['Q1  2024',400,'tabular-nums',0], [' Q1 ',400,'normal',0],
      ['Net\t  sales',400,'normal',1], ['1\u00a0\u00a0000',400,'tabular-nums',0],
    ] as const;
    const results=rows.map(([text,weight,variant,spacing])=>{
      // WebKit can retain the previous label's metrics when a text node is restyled.
      const reference = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      svg.append(reference);
      reference.textContent=text;
      reference.style.font=`${weight} 24px ${family}`;
      reference.style.fontVariantNumeric=variant;
      reference.style.letterSpacing=spacing ? `${spacing}px` : 'normal';
      const expected=reference.getComputedTextLength();
      const actual=measure(text,24,weight,undefined,variant,spacing).width;
      return {text,weight,variant,spacing,expected,actual};
    });
    await Promise.resolve();
    return { early, results, remaining: [...document.body.children].map((node) => node.localName) };
  },{moduleURL: fromWorkspace('packages/vanilla/src/measure-text.ts'),fontURL:fromWorkspace('packages/vanilla/src/__test-fixtures__/static-png/InterVariable.woff2')});
  expect(measured.remaining).toEqual(['svg']);
  const [ones,eights,normal]=measured.results;
  expect(ones.actual).not.toBeCloseTo(measured.early,1);
  expect(ones.actual).toBeCloseTo(eights.actual,1);
  expect(ones.actual).toBeGreaterThan(normal.actual);
  for (const row of measured.results) expect(Math.abs(row.actual-row.expected),JSON.stringify(row)).toBeLessThan(0.2);
});

test('a large batch of numeric labels attaches one measuring SVG in its own document', async ({ page }) => {
  await page.route('**/__batch', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><iframe></iframe>' }),
  );
  await page.goto('/__batch');
  const batches = await page.evaluate(async (url) => {
    const { createMeasureText }: typeof import('../../packages/vanilla/src/measure-text') =
      await import(url);
    const doc = document.querySelector('iframe')!.contentDocument!;
    const measure = createMeasureText('sans-serif', doc);
    const additions = new MutationObserver(() => {});
    additions.observe(doc.body, { childList: true });
    const widthOf = (i: number) =>
      measure('District ' + i, 13, 400, undefined, 'tabular-nums').width;
    const widths = Array.from({ length: 1200 }, (_, i) => widthOf(i));
    const attachments = () =>
      additions.takeRecords().flatMap((record) => [...record.addedNodes].map((node) => node.nodeName));
    const firstPass = attachments();
    const textAfterLayout = doc.body.textContent;
    await Promise.resolve();
    const empty = doc.body.childElementCount === 0;
    const repeated = widths.every((width, i) => width > 0 && widthOf(i) === width);
    const secondPass = attachments();
    additions.disconnect();
    await Promise.resolve();
    return {
      textAfterLayout,
      firstPass,
      secondPass,
      empty,
      repeated,
      remaining: doc.body.childElementCount,
      outer: document.querySelectorAll('svg').length,
    };
  }, fromWorkspace('packages/vanilla/src/measure-text.ts'));
  expect(batches).toEqual({
    textAfterLayout: '',
    firstPass: ['SPAN'],
    secondPass: ['SPAN'],
    empty: true,
    repeated: true,
    remaining: 0,
    outer: 0,
  });
});

test('a reader on the document body restores its pin on the chart during numeric layout', async ({ page }) => {
  await page.route('**/__body-reader', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }),
  );
  await page.goto('/__body-reader');
  const pin = await page.evaluate(async ({ mountURL, readerURL }) => {
    const { createChart }: typeof import('../../packages/vanilla/src/mount') = await import(mountURL);
    const { createReader }: typeof import('../../packages/vanilla/src/reader') = await import(readerURL);
    const spec: import('@opendata-ai/openchart-core').ChartSpec = {
      mark: 'line',
      animation: false,
      data: [{ year: 2024, sales: 12 }, { year: 2025, sales: 18 }],
      encoding: {
        x: { field: 'year', type: 'ordinal' },
        y: { field: 'sales', type: 'quantitative' },
      },
    };
    const host = document.body;
    host.style.cssText = 'width: 600px; height: 400px';
    const chart = createChart(host, spec, { autoResize: false });
    const reader = createReader(host, chart, spec, () => {}, { mode: 'slices' });
    try {
      host.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      const slice = reader.selection.preview!;
      reader.setSelection({ ...reader.selection, preview: null, pinned: [slice] });
      await Promise.resolve();
      const guide = host.querySelector('svg.oc-chart .oc-reader-guides');
      return {
        selected: reader.selection.pinned[0].x.value,
        drawn: guide?.querySelector('line')?.getAttribute('data-reader-slice') === slice.key,
        label: guide?.querySelector('text')?.textContent,
      };
    } finally {
      reader.destroy();
      chart.destroy();
    }
  }, {
    mountURL: fromWorkspace('packages/vanilla/src/mount.ts'),
    readerURL: fromWorkspace('packages/vanilla/src/reader.ts'),
  });
  expect(pin).toEqual({ selected: 2024, drawn: true, label: 'A' });
});

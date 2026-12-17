import { expect, type Locator, type Page, test } from '@playwright/test';
import path from 'node:path';
import type { ChartSpec, GeoMapSpec } from '../../packages/core/src';
import type * as Vanilla from '../../packages/vanilla/src';
import { settleEntrances, waitForResizeSettled } from '../settle';

const source = (file: string) => `/@fs${path.resolve(__dirname, '../../', file)}`;
const vanillaUrl = source('packages/vanilla/src/index.ts');
const coreUrl = source('packages/core/src/index.ts');
const statesUrl = source('node_modules/us-atlas/states-albers-10m.json?import');
const fixture = '/?story=testing--library-contracts--lifecycle&mode=preview';
const scales = [1, 0.5, 1.5];
const bar: ChartSpec = {
  mark: 'bar',
  data: [{ s: 'Alpha', v: 10 }, { s: 'Beta', v: 20 }],
  encoding: { y: { field: 's', type: 'nominal' }, x: { field: 'v', type: 'quantitative' } },
  chrome: { title: 'Scaled host repro' },
  animation: false,
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(fixture);
  await expect(page.getByTestId('library-host').locator('svg')).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    document.body.style.cssText = 'margin:0';
    document.body.replaceChildren();
  });
});

async function chartHost(
  page: Page,
  scale: number | string,
  setup: 'read' | 'edit' | 'drag' | 'auto' | 'resize' | 'tooltip' | 'hidden' = 'read',
): Promise<Locator> {
  await page.evaluate(async ({ vanillaUrl, coreUrl, scale, setup, bar }) => {
    const { createChart }: typeof Vanilla = await import(vanillaUrl);
    const { applyEditTransaction }: typeof import('../../packages/core/src') = await import(coreUrl);
    const frame = document.createElement('div');
    frame.style.cssText = `transform:scale(${scale});transform-origin:0 0;width:800px`;
    const host = document.createElement('div');
    host.id = 'scaled-chart';
    host.style.width = setup === 'resize' ? '370px' : '800px';
    if (setup === 'hidden') host.style.cssText += ';display:none;height:440px';
    if (setup === 'tooltip') host.style.cssText += ';position:static;padding:16px;border:10px solid white';
    if (setup === 'drag') {
      host.style.height = '400px';
      bar.annotations = [{
        type: 'text',
        x: 10,
        y: 'Alpha',
        text: 'Drag this note',
        offset: { dx: 35, dy: -35 },
      }];
    }
    if (setup === 'edit') {
      host.style.height = '500px';
      host.style.padding = '24px';
    }
    frame.append(host);
    const before = document.createElement('button');
    before.textContent = 'Before chart';
    document.body.replaceChildren(before, frame);
    let spec = bar;
    let revision = 0;
    const chart = createChart(host, spec, {
      autoResize: setup === 'auto' || setup === 'resize' || setup === 'hidden',
      interaction: setup === 'drag' || setup === 'edit' ? 'edit' : 'read',
      rowHover: true,
      onMarkClick({ datum, position }) {
        host.dataset.clicked = JSON.stringify({ datum, position });
      },
      onEdit(transaction) {
        const result = applyEditTransaction(spec, transaction);
        if (!result.ok) throw new Error(result.error.reason);
        spec = result.spec;
        chart.update(spec, { revision: ++revision });
      },
    });
    host.addEventListener('add-chrome', () => {
      chart.update({ ...spec, chrome: { ...spec.chrome, subtitle: 'An extra line of chart chrome' } });
    });
  }, { vanillaUrl, coreUrl, scale, setup, bar });
  const host = page.locator('#scaled-chart');
  await settleEntrances(host);
  return host;
}

test('1 | every mount compiles at layout width and tables keep their breakpoint', async ({ page }) => {
  const results = await page.evaluate(async ({ vanillaUrl, statesUrl, scales, bar }) => {
    const {
      createChart, createGeoMap, createTileMap, createBarList, createSankey, createTable, createGraph,
    }: typeof Vanilla = await import(vanillaUrl);
    const { default: features } = await import(statesUrl);
    const layouts: Record<string, (string | number[] | null)[]> = {};
    for (const scale of scales) {
      const measure = (kind: string, mount: (host: HTMLElement) => { destroy(): void }) => {
        const frame = document.createElement('div');
        frame.style.cssText = `transform:scale(${scale});transform-origin:0 0;width:800px`;
        const host = document.createElement('div');
        host.style.cssText = 'width:800px;height:400px';
        if (kind === 'chart') {
          host.style.height = '';
          host.id = scale === 0.5 ? 'b' : scale === 1 ? 'a' : 'c';
        }
        if (kind === 'table') host.style.width = '750px';
        frame.append(host);
        document.body.append(frame);
        const instance = mount(host);
        const table = host.querySelector('.oc-table-wrapper');
        const canvas = host.querySelector('canvas');
        const result = table
          ? ['regular', 'condensed', 'cards'].filter((name) => table.classList.contains(`oc-table--${name}`)).join(' ')
          : canvas ? [canvas.width, canvas.height] : host.querySelector('svg')?.getAttribute('viewBox') ?? null;
        (layouts[kind] ??= []).push(result);
        if (kind !== 'chart') {
          instance.destroy();
          frame.remove();
        }
      };
      measure('chart', (host) => createChart(host, bar, { autoResize: false }));
      measure('layer', (host) => createChart(host, { layer: [bar, bar], animation: false }));
      measure('map', (host) => createGeoMap(host, {
        type: 'map', animation: false, geo: { features, idField: 'name' },
        data: [{ s: 'California', v: 10 }, { s: 'Oregon', v: 20 }],
        encoding: { key: { field: 's', type: 'nominal' }, color: { field: 'v', type: 'quantitative' } },
      }));
      measure('tile map', (host) => createTileMap(host, { type: 'tilemap', data: { CA: 1, OR: 2 }, animation: false }));
      measure('bar list', (host) => createBarList(host, {
        type: 'barlist', animation: false, data: bar.data,
        encoding: { label: { field: 's', type: 'nominal' }, value: { field: 'v', type: 'quantitative' } },
      }));
      measure('sankey', (host) => createSankey(host, {
        type: 'sankey', animation: false, data: [{ a: 'Alpha', b: 'Beta', v: 20 }],
        encoding: { source: { field: 'a', type: 'nominal' }, target: { field: 'b', type: 'nominal' }, value: { field: 'v', type: 'quantitative' } },
      }));
      measure('table', (host) => createTable(host, {
        type: 'table', animation: false, data: bar.data,
        columns: [{ key: 's', label: 'Category' }, { key: 'v', label: 'Value' }],
      }));
      measure('graph', (host) => createGraph(host, {
        type: 'graph', animation: false, nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ source: 'a', target: 'b' }],
      }));
    }
    return layouts;
  }, { vanillaUrl, statesUrl, scales, bar });

  for (const [kind, [normal, smaller, larger]] of Object.entries(results)) {
    expect.soft(normal, kind).toBeTruthy();
    expect.soft(smaller, `${kind} at 0.5`).toEqual(normal);
    expect.soft(larger, `${kind} at 1.5`).toEqual(normal);
  }
  expect(results.table[0]).toBe('regular');
  await expect(page.locator('#b svg')).toHaveAttribute('viewBox', '0 0 800 493.5');
});

test('2 | auto-height still grows with chrome after the first render', async ({ page }) => {
  const sizes = [];
  for (const scale of scales) {
    const host = await chartHost(page, scale, 'auto');
    await waitForResizeSettled(host);
    const svg = host.locator('svg');
    const initial = await svg.getAttribute('viewBox');
    await host.dispatchEvent('add-chrome');
    await waitForResizeSettled(host);
    const grown = await svg.getAttribute('viewBox');
    expect(Number(grown?.split(' ')[3])).toBeGreaterThan(Number(initial?.split(' ')[3]));
    sizes.push({ initial, grown });
  }
  expect(sizes.slice(1)).toEqual([sizes[0], sizes[0]]);

  const hidden = await chartHost(page, 0.5, 'hidden');
  await hidden.evaluate((el) => { el.style.display = ''; });
  await expect(hidden.locator('svg')).toHaveAttribute('viewBox', '0 0 800 440');
  await hidden.dispatchEvent('add-chrome');
  await expect(hidden.locator('svg')).toHaveAttribute('viewBox', '0 0 800 440');
});

async function center(mark: Locator) {
  return mark.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });
}

/** SVG text hit regions can exclude whitespace between glyphs in WebKit. */
async function textHitPoint(text: Locator) {
  await text.scrollIntoViewIfNeeded();
  return text.evaluate((el) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    for (const y of [0.5, 0.35, 0.65]) {
      for (const x of [0.1, 0.25, 0.4, 0.55, 0.7, 0.85]) {
        const point = { x: left + width * x, y: top + height * y };
        const target = document.elementFromPoint(point.x, point.y);
        if (el.contains(target)) return point;
      }
    }
    throw new Error(`No clickable area within '${el.textContent}'`);
  });
}

test('3 | hover tooltips align with the pointer, including non-uniform scale', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let unscaledGap = 12;
  for (const scale of [...scales, '0.5, 1']) {
    const host = await chartHost(page, scale, 'tooltip');
    const mark = host.locator('[data-mark-id="rect-0"]');
    const tooltip = host.getByRole('tooltip');
    await mark.scrollIntoViewIfNeeded();
    async function hoverAndCheck(yScale: number) {
      const pointer = await center(mark);
      await page.mouse.move(pointer.x, pointer.y);
      await expect(tooltip).toContainText('Alpha');
      // Hover can start a transition from the previous pointer position.
      await expect.poll(async () => {
        const box = (await tooltip.boundingBox())!;
        return Math.max(Math.abs(box.x - pointer.x), Math.abs(box.y - pointer.y - unscaledGap * yScale));
      }).toBeLessThan(2);
      return (await tooltip.boundingBox())!.y - pointer.y;
    }
    const gap = await hoverAndCheck(typeof scale === 'number' ? scale : 1);
    if (scale === 1) unscaledGap = gap;
    if (scale === 0.5) {
      await host.evaluate((el) => { el.parentElement!.style.transform = 'scale(0.67)'; });
      await hoverAndCheck(0.67);
    }
  }
  expect(errors).toEqual([]);
});

test('4 | double-clicking the title opens an aligned editor with the same layout font size', async ({ page }) => {
  const fonts = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const scale of scales) {
    const host = await chartHost(page, scale, 'edit');
    const title = host.locator('.oc-title');
    const pointer = await textHitPoint(title);
    await page.mouse.dblclick(pointer.x, pointer.y);
    const editor = host.getByRole('textbox');
    await expect(editor).toBeFocused();
    const [text, box] = await host.evaluate((el) => {
      const rect = (selector: string) => {
        const { x, y, width, height } = el.querySelector(selector)!.getBoundingClientRect();
        return { x, y, width, height };
      };
      return [rect('.oc-title'), rect('textarea')];
    });
    const overlapX = Math.max(0, Math.min(text.x + text.width, box.x + box.width) - Math.max(text.x, box.x));
    const overlapY = Math.max(0, Math.min(text.y + text.height, box.y + box.height) - Math.max(text.y, box.y));
    expect.soft(overlapX * overlapY / (text.width * text.height), `title overlap at ${scale}`).toBeGreaterThanOrEqual(0.8);
    fonts.push(await editor.evaluate((el) => getComputedStyle(el).fontSize));
    const tracking = await title.evaluate((el) => getComputedStyle(el).letterSpacing);
    await expect(editor).toHaveCSS('letter-spacing', tracking);
    await host.evaluate((el) => { el.parentElement!.style.transform = 'scale(0.67)'; });
    await editor.fill('Edited while scaling');
    await editor.press('Enter');
    await expect(title).toHaveText('Edited while scaling');
  }
  expect(fonts.slice(1)).toEqual([fonts[0], fonts[0]]);
  expect(errors).toEqual([]);
});

test('5 | clicking the mark center selects the same datum and keyboard focus outlines it', async ({ page }) => {
  const positions = [];
  for (const scale of scales) {
    const host = await chartHost(page, scale);
    const mark = host.locator('[data-mark-id="rect-0"]');
    await mark.scrollIntoViewIfNeeded();
    const pointer = await center(mark);
    await page.mouse.click(pointer.x, pointer.y);
    const { datum, position } = JSON.parse((await host.getAttribute('data-clicked'))!);
    expect(datum).toEqual({ s: 'Alpha', v: 10 });
    positions.push(position);
    await page.getByRole('button', { name: 'Before chart' }).focus();
    await page.keyboard.press('Tab');
    await expect(host).toBeFocused();
    await expect(mark).toHaveAttribute('aria-selected', 'true');
    await expect(mark).toHaveCSS('outline-width', '2px');
  }
  for (const position of positions.slice(1)) {
    expect(Math.abs(position.x - positions[0].x)).toBeLessThan(2);
    expect(Math.abs(position.y - positions[0].y)).toBeLessThan(2);
  }
});

test('6 | note drag moves 100 layout px per 50 screen px at half scale', async ({ page }) => {
  for (const scale of scales) {
    const host = await chartHost(page, scale, 'drag');
    const note = host.locator('.oc-annotation-label');
    const pointer = await textHitPoint(note);
    const start = await center(note);
    const layoutX = () => note.evaluate((el) => Number(el.getAttribute('x')));
    const before = await layoutX();
    await page.mouse.move(pointer.x, pointer.y);
    await page.mouse.down();
    await page.mouse.move(pointer.x + 100 * scale, pointer.y, { steps: 4 });
    await page.mouse.up();
    await expect.poll(async () => Math.abs(await layoutX() - before - 100)).toBeLessThan(2);
    await expect.poll(async () => Math.abs((await center(note)).x - start.x - 100 * scale)).toBeLessThan(2);
  }
});

test('7 | fractional ResizeObserver width redraws once and settles without flicker', async ({ page }) => {
  for (const scale of [0.67, ...scales]) {
    const host = await chartHost(page, scale, 'resize');
    await waitForResizeSettled(host);
    const initial = await host.locator('svg').getAttribute('viewBox');
    const widths = await host.evaluateHandle((el) => {
      const rendered: string[] = [];
      const draws = new MutationObserver((records) => {
        for (const _record of records) {
          rendered.push(el.querySelector('svg')!.getAttribute('viewBox')!.split(' ')[2]);
        }
      });
      draws.observe(el, { attributeFilter: ['data-oc-render-gen'] });
      el.style.width = '800.5px';
      return { rendered, stop: () => draws.disconnect() };
    });
    // The width change crosses a chrome breakpoint. The new SVG height
    // triggers a second observation, which must be recognized as our own.
    await expect(host.locator('svg')).not.toHaveAttribute('viewBox', initial!);
    await waitForResizeSettled(host);
    await host.evaluate((el) => { el.parentElement!.style.transform = 'scale(0.8)'; });
    await waitForResizeSettled(host);
    const rendered = await widths.evaluate(({ rendered, stop }) => { stop(); return rendered; });
    expect(rendered, `draws at scale ${scale}`).toHaveLength(1);
    expect(rendered).toEqual(['800.5']);
    await widths.dispose();
  }
});

test('hit testing | row hover outlines the hovered bar', async ({ page }) => {
  for (const scale of scales) {
    const host = await chartHost(page, scale);
    const mark = host.locator('[data-mark-id="rect-1"]');
    const pointer = await center(mark);
    await page.mouse.move(pointer.x, pointer.y);
    const outline = host.locator('.oc-row-hover rect').last();
    await expect(outline).toBeVisible();
    const geometry = (el: Element) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return [x, y, width, height];
    };
    const drawn = await outline.evaluate(geometry);
    const barBox = await mark.evaluate(geometry);
    drawn.forEach((value, axis) => expect(value).toBeCloseTo(barBox[axis], 2));
  }
});

for (const mode of ['observations', 'slices', 'canvas'] as const) {
  test(`hit testing | ${mode} returns the datum at the rendered point`, async ({ page }) => {
    for (const scale of scales) {
      const pointer = await page.evaluate(async ({ vanillaUrl, scale, mode }) => {
        const { createChart, createReader }: typeof Vanilla = await import(vanillaUrl);
        const frame = document.createElement('div');
        frame.style.cssText = `transform:scale(${scale});transform-origin:0 0;width:800px`;
        const host = document.createElement('div');
        host.id = 'hit-chart';
        host.style.cssText = 'width:800px;height:400px';
        frame.append(host);
        document.body.replaceChildren(frame);
        const spec: ChartSpec = {
          mark: mode === 'slices' ? { type: 'line', point: true } : 'point',
          animation: false,
          data: [{ id: 'start', x: 0, y: 0 }, { id: 'middle', x: 5, y: 5 }, { id: 'end', x: 10, y: 10 }],
          encoding: {
            x: { field: 'x', type: mode === 'slices' ? 'ordinal' : 'quantitative' },
            y: { field: 'y', type: 'quantitative' },
            key: { field: 'id', type: 'nominal' },
          },
        };
        const chart = createChart(host, spec, {
          autoResize: false,
          renderer: mode === 'canvas' ? 'canvas' : 'svg',
          onMarkClick({ datum }) {
            if (mode === 'canvas') host.dataset.hit = JSON.stringify(datum);
          },
        });
        if (mode === 'observations') {
          createReader(host, chart, spec, ({ pinned }) => {
            if (pinned.length) host.dataset.hit = JSON.stringify(pinned[0].datum);
          }, { mode });
        } else if (mode === 'slices') {
          createReader(host, chart, spec, ({ pinned }) => {
            if (pinned.length) {
              host.dataset.hit = JSON.stringify(pinned[0].members[0].observations[0].datum);
            }
          }, { mode });
        }
        const mark = chart.layout.marks.find((mark) => mark.type === 'point' && mark.data.id === 'middle');
        if (mark?.type !== 'point') throw new Error('Missing the middle point');
        const toScreen = () => {
          const { x, y } = new DOMPoint(mark.cx, mark.cy).matrixTransform(host.querySelector('svg')!.getScreenCTM()!);
          return { x, y };
        };
        host.addEventListener('scale-again', () => {
          frame.style.transform = 'scale(0.67)';
          host.dataset.nextPoint = JSON.stringify(toScreen());
          delete host.dataset.hit;
        });
        return toScreen();
      }, { vanillaUrl, scale, mode });
      await page.mouse.click(pointer.x, pointer.y);
      const host = page.locator('#hit-chart');
      const datum = JSON.stringify({ id: 'middle', x: 5, y: 5 });
      await expect(host).toHaveAttribute('data-hit', datum);
      if (mode === 'canvas' && scale === 0.5) {
        // The pointer remains inside the canvas, so this has no pointerenter or resize.
        await host.dispatchEvent('scale-again');
        const next = JSON.parse((await host.getAttribute('data-next-point'))!);
        await page.mouse.click(next.x, next.y);
        await expect(host).toHaveAttribute('data-hit', datum);
      }
    }
  });
}

test('hit testing | map reader pins the point and map zoom preserves its cursor anchor', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const scale of [...scales, '0.5, 1']) {
    await page.evaluate(async ({ vanillaUrl, statesUrl, scale }) => {
      const { createGeoMap, createGeoReader }: typeof Vanilla = await import(vanillaUrl);
      const { default: features } = await import(statesUrl);
      const frame = document.createElement('div');
      frame.style.cssText = `transform:scale(${scale});transform-origin:0 0;width:800px`;
      const host = document.createElement('div');
      host.id = 'hit-map';
      host.style.cssText = 'width:800px;height:400px';
      frame.append(host);
      document.body.replaceChildren(frame);
      const spec: GeoMapSpec = {
        type: 'map',
        geo: { features, idField: 'name', zoom: { controls: false } },
        data: [],
        encoding: {},
        animation: false,
        points: {
          feature: { field: 'state', type: 'nominal' },
          key: { field: 'city', type: 'nominal' },
          data: [
            { city: 'California point', state: 'California' },
            { city: 'Nevada point', state: 'Nevada' },
          ],
        },
      };
      const map = createGeoMap(host, spec, { autoResize: false });
      createGeoReader(host, map, spec, ({ pinned }) => {
        if (pinned.length) host.dataset.hit = JSON.stringify(pinned[0].datum);
      });
      host.addEventListener('read-camera', () => { host.dataset.camera = JSON.stringify(map.getCamera()); });
    }, { vanillaUrl, statesUrl, scale });
    const host = page.locator('#hit-map');
    const mark = host.locator('[data-point-key="California point"]');
    const point = await center(mark);
    await page.mouse.click(point.x, point.y);
    await expect(host).toHaveAttribute('data-hit', JSON.stringify({ city: 'California point', state: 'California' }));

    // Zoom well inside the map frame and compare to the cursor, so the map
    // camera's edge clamp cannot move the anchor.
    const centralPoint = host.locator('[data-point-key="Nevada point"]');
    const anchor = await center(centralPoint);
    await host.dispatchEvent('wheel', { clientX: anchor.x, clientY: anchor.y, ctrlKey: true, deltaY: -120 });
    const camera = async () => {
      await host.dispatchEvent('read-camera');
      return JSON.parse((await host.getAttribute('data-camera'))!);
    };
    await expect.poll(async () => (await camera()).k).toBeGreaterThan(1);
    const after = await center(centralPoint);
    expect(Math.hypot(after.x - anchor.x, after.y - anchor.y)).toBeLessThan(2);
    if (scale === '0.5, 1') {
      await page.mouse.move(after.x, after.y);
      await page.mouse.down();
      await page.mouse.move(after.x, after.y - 20, { steps: 4 });
      await page.mouse.up();
      await expect.poll(async () => Math.abs((await center(centralPoint)).y - after.y + 20)).toBeLessThan(2);
    }
  }
});

test('hit testing | graph canvas selects a node at the projected center', async ({ page }) => {
  for (const scale of scales) {
    const fixtureGraph = await page.evaluateHandle(async ({ vanillaUrl, scale }) => {
      const { createGraph }: typeof Vanilla = await import(vanillaUrl);
      const frame = document.createElement('div');
      frame.style.cssText = `transform:scale(${scale});transform-origin:0 0;width:800px`;
      const host = document.createElement('div');
      host.id = 'hit-graph';
      host.style.cssText = 'width:800px;height:400px';
      frame.append(host);
      document.body.replaceChildren(frame);
      return createGraph(host, { type: 'graph', animation: false, nodes: [{ id: 'target', label: 'Target' }], edges: [] }, {
        autoResize: false,
        onSelectionChange(ids) { host.dataset.selected = JSON.stringify(ids); },
      });
    }, { vanillaUrl, scale });
    await expect.poll(() => fixtureGraph.evaluate((graph) => graph.entrancePlayed)).toBe(true);
    await fixtureGraph.evaluate((graph) => graph.zoomToNode('target', { duration: 0 }));
    const host = page.locator('#hit-graph');
    const pointer = await center(host.locator('canvas'));
    await page.mouse.click(pointer.x, pointer.y);
    await expect(host).toHaveAttribute('data-selected', '["target"]');
    await fixtureGraph.evaluate((graph) => graph.destroy());
    await fixtureGraph.dispose();
  }
});

test('sizing | a host with a classic scrollbar measures its content box in both box-sizing modes', async ({ page, browserName }) => {
  // Playwright launches Chromium with --hide-scrollbars, so no gutter exists to measure there.
  test.skip(browserName === 'chromium', 'headless Chromium draws no classic scrollbars');
  const layoutUrl = source('packages/vanilla/src/layout-size.ts');
  const results = await page.evaluate(async ({ layoutUrl, vanillaUrl, bar }) => {
    const { layoutSize, layoutScale }: typeof import('../../packages/vanilla/src/layout-size') = await import(layoutUrl);
    const { createChart }: typeof Vanilla = await import(vanillaUrl);
    const style = document.createElement('style');
    style.textContent = '.oc-scroll-host::-webkit-scrollbar{width:15px;height:15px;background:#ccc}';
    document.head.append(style);
    const out = [];
    for (const boxSizing of ['content-box', 'border-box']) {
      const host = document.createElement('div');
      host.className = 'oc-scroll-host';
      host.style.cssText = `box-sizing:${boxSizing};width:600px;height:300px;overflow-y:scroll;padding:10px;border:2px solid #000`;
      const probe = document.createElement('div');
      probe.style.height = '1px';
      const chartHost = document.createElement('div');
      host.append(probe, chartHost);
      const spacer = document.createElement('div');
      spacer.style.height = '1000px';
      host.append(spacer);
      document.body.append(host);
      const chart = createChart(chartHost, structuredClone(bar));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      out.push({
        boxSizing,
        size: layoutSize(host).width,
        content: probe.getBoundingClientRect().width,
        scale: layoutScale(host),
        viewBox: chartHost.querySelector('svg')?.getAttribute('viewBox')?.split(' ')[2],
      });
      chart.destroy();
    }
    return out;
  }, { layoutUrl, vanillaUrl, bar });

  for (const r of results) {
    // Only meaningful when the engine draws a classic (space-taking) scrollbar.
    expect(r.content, `${r.boxSizing} has a scrollbar gutter`).toBeLessThan(r.boxSizing === 'content-box' ? 600 : 576);
    expect(r.size, r.boxSizing).toBeCloseTo(r.content, 1);
    expect(r.scale, r.boxSizing).toEqual({ x: 1, y: 1 });
    expect(Number(r.viewBox), r.boxSizing).toBeCloseTo(r.content, 1);
  }
});

import { expect, type Locator, type Page, test } from '@playwright/test';
import path from 'node:path';
import type { GeoMapSpec, TileMapSpec } from '../../packages/core/src';
import type * as Vanilla from '../../packages/vanilla/src';

const source = (file: string) => `/@fs${path.resolve(__dirname, '../../', file)}`;
const vanillaUrl = source('packages/vanilla/src/index.ts');
const statesUrl = source('node_modules/us-atlas/states-albers-10m.json?import');
const fixture = '/?story=testing--library-contracts--lifecycle&mode=preview';
const width = 800;

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(fixture);
  await expect(page.getByTestId('library-host').locator('svg')).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    document.body.style.margin = '0';
    document.body.replaceChildren();
  });
});

function mountMap(
  page: Page,
  {
    authoredWidth,
    height,
    cssHeight,
    hostWidth = width,
    minHeight,
    autoResize = true,
  }: {
    authoredWidth?: number;
    height?: number;
    cssHeight?: number;
    hostWidth?: number;
    minHeight?: number;
    autoResize?: boolean;
  } = {},
) {
  return page.evaluateHandle(
    async ({
      vanillaUrl,
      statesUrl,
      hostWidth,
      authoredWidth,
      height,
      cssHeight,
      minHeight,
      autoResize,
    }) => {
      const { createGeoMap }: typeof Vanilla = await import(vanillaUrl);
      const { default: features } = await import(statesUrl);
      const host = document.createElement('div');
      host.style.width = `${hostWidth}px`;
      host.style.height = cssHeight === undefined ? 'auto' : `${cssHeight}px`;
      if (minHeight !== undefined) host.style.minHeight = `${minHeight}px`;
      document.body.append(host);
      const spec: GeoMapSpec = {
        type: 'map',
        width: authoredWidth,
        geo: { features, idField: 'name', zoom: true },
        data: [{ state: 'California', value: 10 }],
        encoding: {
          key: { field: 'state', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
        chrome: { title: 'Population by state', source: 'Test source' },
        animation: false,
      };
      const map = createGeoMap(host, height === undefined ? spec : { ...spec, height }, {
        autoResize,
      });
      return { map, spec };
    },
    { vanillaUrl, statesUrl, hostWidth, authoredWidth, height, cssHeight, minHeight, autoResize },
  );
}

function mountTileMap(
  page: Page,
  {
    hostWidth = width,
    minHeight,
    autoResize = true,
    specOverrides = {},
  }: {
    hostWidth?: number;
    minHeight?: number;
    autoResize?: boolean;
    specOverrides?: Partial<TileMapSpec>;
  } = {},
) {
  return page.evaluateHandle(
    async ({ vanillaUrl, hostWidth, minHeight, autoResize, specOverrides }) => {
      const { createTileMap }: typeof Vanilla = await import(vanillaUrl);
      const host = document.createElement('div');
      host.style.cssText = `width:${hostWidth}px;height:auto`;
      if (minHeight !== undefined) host.style.minHeight = `${minHeight}px`;
      document.body.append(host);
      const spec: TileMapSpec = {
        type: 'tilemap',
        data: { CA: 10, OR: 20 },
        chrome: { title: 'Population by state' },
        animation: false,
        ...specOverrides,
      };
      const map = createTileMap(host, spec, { autoResize });
      return { map, spec };
    },
    { vanillaUrl, hostWidth, minHeight, autoResize, specOverrides },
  );
}

async function expectSvgBox(svg: Locator, width: number, height: number) {
  await expect
    .poll(() =>
      svg.evaluate(
        (element, expected) => {
          const { width, height } = element.getBoundingClientRect();
          return Math.max(Math.abs(width - expected.width), Math.abs(height - expected.height));
        },
        { width, height },
      ),
    )
    .toBeLessThan(0.02);
  const viewBox = await svg.getAttribute('viewBox');
  const [x, y, viewWidth, viewHeight] = viewBox?.split(' ').map(Number) ?? [];
  expect([x, y, viewWidth]).toEqual([0, 0, width]);
  expect(viewHeight).toBeCloseTo(height, 1);
}

function readSvgHeight(svg: Locator): Promise<number> {
  return svg.evaluate((element) => element.getBoundingClientRect().height);
}

test('map width-only spec keeps the same auto height across host widths', async ({ page }) => {
  await mountMap(page, { hostWidth: 400, authoredWidth: 400, autoResize: false });
  await mountMap(page, { authoredWidth: 400, autoResize: false });

  const svg = page.locator('svg.oc-map');
  await expectSvgBox(svg.nth(1), 400, await readSvgHeight(svg.nth(0)));
});

test('tile map width-only spec keeps the same auto height across host widths', async ({ page }) => {
  // Grow mode makes the selected budget visible even when the grid is width-bound.
  const specOverrides: Partial<TileMapSpec> = { width: 400, chromeLayout: 'grow' };
  await mountTileMap(page, { hostWidth: 400, specOverrides, autoResize: false });
  await mountTileMap(page, { specOverrides, autoResize: false });

  const svg = page.locator('svg.oc-tilemap');
  await expectSvgBox(svg.nth(1), 400, await readSvgHeight(svg.nth(0)));
});

test('map returns to its initial height on a min-height host', async ({ page }) => {
  const mounted = await mountMap(page, { minHeight: 400, autoResize: false });
  const svg = page.locator('svg.oc-map');
  const initialHeight = await readSvgHeight(svg);
  expect(initialHeight).toBeLessThan(700);
  await expectSvgBox(svg, width, initialHeight);

  await mounted.evaluate(({ map, spec }) => map.update({ ...spec, height: 700 }));
  await expectSvgBox(svg, width, 700);

  await mounted.evaluate(({ map, spec }) => map.update(spec));
  await expectSvgBox(svg, width, initialHeight);
});

test('tile map returns to its initial height on a min-height host', async ({ page }) => {
  const mounted = await mountTileMap(page, { minHeight: 400, autoResize: false });
  const svg = page.locator('svg.oc-tilemap');
  const initialHeight = await readSvgHeight(svg);
  expect(initialHeight).toBeLessThan(700);
  await expectSvgBox(svg, width, initialHeight);

  await mounted.evaluate(({ map, spec }) => map.update({ ...spec, height: 700 }));
  await expectSvgBox(svg, width, 700);

  await mounted.evaluate(({ map, spec }) => map.update(spec));
  await expectSvgBox(svg, width, initialHeight);
});

test('map adds and removes a spec height on the same auto-height host', async ({ page }) => {
  const mounted = await mountMap(page);
  const svg = page.locator('svg.oc-map');
  const autoHeight = await mounted.evaluate(
    ({ map }) =>
      map.layout.width * 0.625 + map.layout.chrome.topHeight + map.layout.chrome.bottomHeight,
  );
  expect(autoHeight).toBeGreaterThan(500);
  await expectSvgBox(svg, width, autoHeight);

  await mounted.evaluate(({ map, spec }) => map.update({ ...spec, height: 700 }));
  await expectSvgBox(svg, width, 700);

  await mounted.evaluate(({ map, spec }) => map.update(spec));
  await expectSvgBox(svg, width, autoHeight);
});

test('tile map returns to its auto budget after removing the spec size', async ({ page }) => {
  const mounted = await mountTileMap(page);
  const svg = page.locator('svg.oc-tilemap');
  const autoHeight = await mounted.evaluate(({ map }) => map.layout.height);
  expect(autoHeight).toBeGreaterThan(0);
  expect(autoHeight).toBeLessThan(700);
  await expectSvgBox(svg, width, autoHeight);

  await mounted.evaluate(({ map, spec }) => map.update({ ...spec, height: 700 }));
  await expectSvgBox(svg, width, 700);

  await mounted.evaluate(({ map, spec }) => map.update(spec));
  await expectSvgBox(svg, width, autoHeight);

  await mounted.evaluate(({ map, spec }) => map.update({ ...spec, width: 600, height: 700 }));
  await expectSvgBox(svg, 600, 700);
});

test('map mounts at 700px with default chrome on both auto and fixed CSS hosts', async ({
  page,
}) => {
  const auto = await mountMap(page, { height: 700 });
  const fixed = await mountMap(page, { height: 700, cssHeight: 400 });
  const svg = page.locator('svg.oc-map');
  await expectSvgBox(svg.nth(0), width, 700);
  await expectSvgBox(svg.nth(1), width, 700);

  await auto.evaluate(({ map }) => {
    map.setTheme({ darkMode: 'force' });
    map.resize();
  });
  await expectSvgBox(svg.nth(0), width, 700);

  await fixed.evaluate(({ map, spec }) => map.update(spec));
  await expectSvgBox(svg.nth(1), width, 400);
});

test('reader Ctrl+wheel zoom and reset fit the 700px map', async ({ page }) => {
  const mounted = await mountMap(page, { authoredWidth: 600, height: 700, autoResize: false });
  const reference = await mountMap(page, { authoredWidth: 600, cssHeight: 700, autoResize: false });
  const svg = page.locator('svg.oc-map').first();
  const controls = page.getByRole('group', { name: 'Map zoom' }).first();
  const fitted = await reference.evaluate(({ map }) => map.getCamera());
  const box = await svg.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  });
  expect.soft(box.height).toBe(700);
  const controlsRight = await controls.evaluate((element) => element.getBoundingClientRect().right);
  expect.soft(controlsRight).toBeLessThanOrEqual(box.x + box.width);

  await svg.dispatchEvent('wheel', {
    clientX: box.x + box.width * 0.55,
    clientY: box.y + box.height * 0.55,
    ctrlKey: true,
    deltaY: -240,
  });
  const camera = () => mounted.evaluate(({ map }) => map.getCamera());
  await expect.poll(async () => (await camera()).k).toBeGreaterThan(1);

  await controls.getByRole('button', { name: 'Reset zoom' }).click();
  await expect.poll(camera).toEqual(fitted);
  await expectSvgBox(svg, 600, 700);
});

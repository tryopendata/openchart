/**
 * `backgroundColor` and `colorSpace` on PNG, JPG and WebP export, read back from the
 * encoded files. Only a real browser encodes and decodes them.
 */

import { expect, test } from '@playwright/test';
import type * as Vanilla from '../../packages/vanilla/src';
import inputs from '../../scripts/verification/inputs.json';

const chart = {
  mark: 'bar',
  data: [
    { c: 'A', v: 3 },
    { c: 'B', v: 5 },
  ],
  encoding: { x: { field: 'v', type: 'quantitative' }, y: { field: 'c', type: 'nominal' } },
};
const table = {
  type: 'table',
  columns: [{ key: 'c' }, { key: 'v' }],
  data: chart.data,
};
const input = (id: string) => inputs.find((row) => row.id === id)!.spec;

const families = [
  { factory: 'createChart', spec: chart, formats: ['png', 'jpg', 'webp'] },
  { factory: 'createTable', spec: table, formats: ['png'] },
  { factory: 'createGeoMap', spec: input('maps/choropleth-basic'), formats: ['png', 'jpg', 'webp'] },
  { factory: 'createTileMap', spec: input('maps/tile-basic'), formats: ['png', 'jpg', 'webp'] },
  { factory: 'createBarList', spec: input('comparison/barlist-groups'), formats: ['png', 'jpg', 'webp'] },
  { factory: 'createSankey', spec: input('flow/sankey-basic'), formats: ['png', 'jpg', 'webp'] },
] as const;

type Pixel = number[];

/** WebKit's canvas cannot encode WebP. */
const encodable = (formats: readonly string[], browserName: string) =>
  formats.filter((format) => browserName !== 'webkit' || format !== 'webp');

/** Export with each option set and return the stored corner pixel, ignoring any color profile. */
async function corners(
  page: import('@playwright/test').Page,
  args: {
    factory: string;
    spec: unknown;
    background: string;
    formats: readonly string[];
    options: Record<string, string>[];
  },
): Promise<Record<string, Pixel[]>> {
  await page.goto('/?story=testing--fixtures--theme-chrome&mode=preview');
  return page.evaluate(
    async ({ url, factory, spec, background, formats, options }) => {
      const api = (await import(url)) as typeof Vanilla;
      const host = document.createElement('div');
      host.style.cssText = 'width: 600px; height: 400px';
      document.body.replaceChildren(host);
      const create = api[factory as 'createChart'];
      const view = create(host, { ...(spec as object), animation: false } as never, {
        autoResize: false,
        theme: { colors: { background } },
      });
      const result: Record<string, number[][]> = {};
      for (const format of formats) {
        result[format] = [];
        for (const option of options) {
          const blob = await view.export(format as 'png', { ...option, embedFonts: false });
          const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
          const context = new OffscreenCanvas(1, 1).getContext('2d')!;
          // Past the outermost pixels, which a fractional export height can blend.
          context.drawImage(bitmap, -2, -2);
          result[format].push([...context.getImageData(0, 0, 1, 1).data]);
        }
      }
      view.destroy();
      return result;
    },
    { url: `/@fs${process.cwd()}/packages/vanilla/src/index.ts`, ...args },
  );
}

/** JPG and WebP are lossy, so a flat fill can land a few levels away. */
function expectPixel(actual: Pixel, expected: Pixel) {
  for (const [i, channel] of expected.entries())
    expect(Math.abs(actual[i] - channel), `${actual} vs ${expected}`).toBeLessThanOrEqual(3);
}

for (const { factory, spec, formats: allFormats } of families) {
  test(`${factory} paints backgroundColor and writes the requested color space`, async ({
    page,
    browserName,
  }) => {
    const formats = encodable(allFormats, browserName);
    const result = await corners(page, {
      factory,
      spec,
      background: 'transparent',
      formats,
      options: [
        { backgroundColor: '#ff0000', colorSpace: 'srgb' },
        { backgroundColor: '#ff0000' },
      ],
    });
    for (const format of formats) {
      expectPixel(result[format][0], [255, 0, 0, 255]);
      // sRGB red in Display P3 coordinates. WebKit applies the file's profile even when told
      // not to, so there it reads back as sRGB red.
      expectPixel(result[format][1], browserName === 'webkit' ? [255, 0, 0, 255] : [234, 51, 35, 255]);
    }
  });
}

test('the background shows through a translucent chart, and invalid colors are ignored', async ({
  page,
  browserName,
}) => {
  const formats = encodable(['png', 'jpg', 'webp'], browserName);
  const warnings: string[] = [];
  page.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()));
  const result = await corners(page, {
    factory: 'createChart',
    spec: chart,
    background: 'rgba(0,0,0,0.6)',
    formats,
    options: [
      { colorSpace: 'srgb' },
      { colorSpace: 'srgb', backgroundColor: '#ffffff' },
      { colorSpace: 'srgb', backgroundColor: 'var(--page)' },
    ],
  });
  for (const format of formats) {
    const [plain, white, invalid] = result[format];
    expectPixel(plain, format === 'jpg' ? [0, 0, 0, 255] : [0, 0, 0, 153]);
    expectPixel(white, [102, 102, 102, 255]);
    expect(invalid).toEqual(plain);
  }
  expect(warnings.filter((text) => text.includes('backgroundColor "var(--page)"'))).toHaveLength(
    formats.length,
  );
});

test('a transparent table keeps its opaque surface without a usable backgroundColor', async ({ page }) => {
  const { png } = await corners(page, {
    factory: 'createTable',
    spec: table,
    background: 'transparent',
    formats: ['png'],
    options: [
      { colorSpace: 'srgb' },
      { colorSpace: 'srgb', backgroundColor: 'var(--page)' },
    ],
  });
  expect(png).toEqual([
    [255, 255, 255, 255],
    [255, 255, 255, 255],
  ]);
});

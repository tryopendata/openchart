// Run from the repo root after `bun run build`:
// bun packages/vanilla/src/__test-fixtures__/static-png/capture.mjs
// Uses Playwright and the real exportPNG -> embedded fonts -> SVG Image -> canvas path.

import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const dir = fileURLToPath(new URL('.', import.meta.url));
const server = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { port: 61001, strictPort: true },
  optimizeDeps: { include: ['buffer', 'fontkit'] },
});
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(
    'http://localhost:61001/packages/vanilla/src/__test-fixtures__/static-png/Inter-OFL.txt',
  );
  const result = await page.evaluate(async () => {
    const prefix = '/packages/vanilla/src/';
    const { renderStaticParts } = await import(`${prefix}static-render.ts`);
    const renderStaticSVG = (spec, options) => renderStaticParts(spec, options).serialize();
    const { exportPNG } = await import(`${prefix}export.ts`);
    const { createMeasureText } = await import(`${prefix}measure-text.ts`);
    const { fixtures, family, width, height, strings, mixedStrings } = await import(
      `${prefix}__test-fixtures__/static-png/fixtures.ts`
    );
    const data = new Uint8Array(
      await (
        await fetch(`${prefix}__test-fixtures__/static-png/InterVariable.woff2`)
      ).arrayBuffer(),
    );
    const face = new FontFace(family, data, { weight: '100 900' });
    await face.load();
    document.fonts.add(face);
    await document.fonts.ready;
    const measure = createMeasureText(family);
    const extraFonts = [];
    for (const [extraFamily, file, format] of [
      ['Noto Fixture', 'NotoSansArabic.woff2', 'woff2'],
      ['Distinctive', 'Distinctive.ttf', 'truetype'],
    ]) {
      const bytes = new Uint8Array(
        await (await fetch(`${prefix}__test-fixtures__/static-png/${file}`)).arrayBuffer(),
      );
      const extraFace = new FontFace(extraFamily, bytes);
      await extraFace.load();
      document.fonts.add(extraFace);
      extraFonts.push({ family: extraFamily, data: bytes, format });
    }
    const mixed = mixedStrings.map((text) => ({
      text,
      size: 24,
      ...measure(text, 24, 400, 'Noto Fixture'),
    }));
    const otfData = await (
      await fetch(`${prefix}__test-fixtures__/static-png/SourceSerif4-Regular.otf`)
    ).arrayBuffer();
    const otfFace = new FontFace('SerifFixture', otfData);
    await otfFace.load();
    document.fonts.add(otfFace);
    extraFonts.push({ family: 'SerifFixture', data: new Uint8Array(otfData), format: 'opentype' });
    const otf = {
      text: 'Monthly observations',
      size: 16,
      ...measure('Monthly observations', 16, 400, 'SerifFixture'),
    };
    const metrics = strings.flatMap((text) =>
      [400, 550, 700].map((weight) => ({
        text,
        weight,
        size: 16,
        ...measure(text, 16, weight, family),
      })),
    );
    const images = {};
    for (const [name, original] of Object.entries(fixtures))
      for (const darkMode of ['off', 'force']) {
        const spec = {
          ...original,
          theme: {
            ...original.theme,
            fonts: { ...original.theme?.fonts, family: original.theme?.fonts?.family ?? family },
          },
        };
        const svg = new DOMParser().parseFromString(
          renderStaticSVG(spec, { width, height, darkMode, measureText: measure }),
          'image/svg+xml',
        ).documentElement;
        svg.setAttribute('width', String(width));
        svg.setAttribute('height', String(height));
        svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
        const blob = await exportPNG(svg, {
          dpi: 1,
          fonts: [{ family, weight: '100 900', data }, ...extraFonts],
        });
        // exportPNG can emit a Display-P3 profile. Normalize to sRGB so PNGjs's
        // untagged byte comparisons compare the same colors on every host.
        const image = await createImageBitmap(blob);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d', { colorSpace: 'srgb' }).drawImage(image, 0, 0);
        image.close();
        images[`${name}-${darkMode}`] = canvas.toDataURL('image/png').split(',')[1];
      }
    return { images, metrics, otf, mixed, browser: navigator.userAgent };
  });
  for (const [name, png] of Object.entries(result.images))
    await writeFile(`${dir}${name}.png`, Buffer.from(png, 'base64'));
  await writeFile(
    `${dir}browser-metrics.json`,
    `${JSON.stringify({ browser: result.browser, metrics: result.metrics, otf: result.otf, mixed: result.mixed }, null, 2)}\n`,
  );
  console.log(
    `Captured ${Object.keys(result.images).length} PNGs and ${result.metrics.length} metrics.`,
  );
} finally {
  await browser.close();
  await server.close();
}

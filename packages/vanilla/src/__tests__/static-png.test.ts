// @vitest-environment node
/**
 * Browser baselines: `bun run build`, then
 * `bun packages/vanilla/src/__test-fixtures__/static-png/capture.mjs`.
 * Playwright runs the existing exportPNG path with embedded fixture fonts and
 * real canvas measurement; PNG color profiles are normalized to sRGB.
 * We compare premultiplied RGBA (hidden RGB in transparent pixels has no
 * visual meaning), allowing a mean channel difference of 2/255 and at most
 * 2.5% of pixels differing by >32: Skia and tiny-skia antialiasing
 * differ at glyph/stroke edges. Both checks reject lost text or shifted layout.
 */
import { readFileSync } from 'node:fs';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { family, fixtures, height, width } from '../__test-fixtures__/static-png/fixtures';
import { renderStaticSVG } from '../static';
import {
  renderStaticPNG,
  type StaticFont,
  StaticFontError,
  StaticPNGError,
} from '../static-png-entry';

const data = (name: string) =>
  readFileSync(new URL(`../__test-fixtures__/static-png/${name}`, import.meta.url));
const fonts: StaticFont[] = [
  { family, weight: [100, 900], data: data('InterVariable.woff2') },
  { family: 'Noto Fixture', data: data('NotoSansArabic.woff2') },
  { family: 'Distinctive', data: data('Distinctive.ttf') },
  { family: 'SerifFixture', data: data('SourceSerif4-Regular.otf') },
];
const options = { width, height, scale: 1, fonts };
function decode(bytes: Uint8Array) {
  expect([...bytes.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  return PNG.sync.read(Buffer.from(bytes));
}
function difference(
  actual: PNG,
  expected: PNG,
  rect = { x: 0, y: 0, width: actual.width, height: actual.height },
) {
  let total = 0,
    different = 0;
  for (let y = rect.y; y < rect.y + rect.height; y++)
    for (let x = rect.x; x < rect.x + rect.width; x++) {
      const i = (y * actual.width + x) * 4;
      let max = 0;
      for (let c = 0; c < 4; c++) {
        const diff = Math.abs(
          c === 3
            ? actual.data[i + c] - expected.data[i + c]
            : (actual.data[i + c] * actual.data[i + 3]) / 255 -
                (expected.data[i + c] * expected.data[i + 3]) / 255,
        );
        total += diff;
        max = Math.max(max, diff);
      }
      if (max > 32) different++;
    }
  return {
    mean: total / (rect.width * rect.height * 4),
    ratio: different / (rect.width * rect.height),
  };
}

describe('renderStaticPNG without a DOM', () => {
  it.each([
    'bar',
    'line',
    'table',
    'map',
  ])('uses the same publisher roles for %s measurement and PNG paint', async (name) => {
    const spec = { ...fixtures[name], theme: undefined, chrome: { title: 'AVATAR Toffee office' } };
    const hostTheme = { '--oc-font-family': family, '--oc-title-size': 35, '--oc-text': '#3a2170' };
    const theme = {
      fonts: { family },
      chrome: { title: { fontSize: 35 } },
      colors: { text: '#3a2170' },
    };
    const expected = decode(await renderStaticPNG(spec, { ...options, theme }));
    const actual = decode(await renderStaticPNG(spec, { ...options, hostTheme }));
    const plain = decode(await renderStaticPNG(spec, options));
    expect(actual.data.equals(expected.data)).toBe(true);
    expect(actual.data.equals(plain.data)).toBe(false);
  });

  it.each([
    'line',
    'bar',
    'table',
    'map',
  ])('renders %s at the requested scale, with a different dark image', async (name) => {
    expect(typeof document).toBe('undefined');
    const light = decode(await renderStaticPNG(fixtures[name], { ...options, scale: 1.5 }));
    const dark = decode(
      await renderStaticPNG(fixtures[name], { ...options, scale: 1.5, darkMode: 'force' }),
    );
    expect({ width: light.width, height: light.height }).toEqual({ width: 960, height: 630 });
    expect(dark.data.equals(light.data)).toBe(false);
    const colors = new Set(
      Array.from({ length: light.width * light.height }, (_, i) => light.data.readUInt32BE(i * 4)),
    );
    expect(colors.size).toBeGreaterThan(30);
  });
  for (const [name, original] of Object.entries(fixtures))
    for (const darkMode of ['off', 'force'] as const) {
      it(`matches browser export: ${name}-${darkMode}`, async () => {
        const spec = {
          ...original,
          theme: {
            ...original.theme,
            fonts: { ...original.theme?.fonts, family: original.theme?.fonts?.family ?? family },
          },
        };
        const actual = decode(await renderStaticPNG(spec, { ...options, darkMode }));
        const expected = decode(data(`${name}-${darkMode}.png`));
        expect([actual.width, actual.height]).toEqual([expected.width, expected.height]);
        const { mean, ratio } = difference(actual, expected);
        console.log(
          `${name}-${darkMode}: mean=${mean.toFixed(4)}, pixels>32=${(ratio * 100).toFixed(4)}%`,
        );
        expect(mean).toBeLessThan(2);
        expect(ratio).toBeLessThan(0.025);
        if (name === 'typography')
          for (const rect of [
            { x: 0, y: 0, width, height: 85 },
            { x: 20, y: 140, width: 180, height: 35 },
            { x: 0, y: 222, width: 220, height: 35 },
          ]) {
            const crop = (png: PNG) => {
              const bytes = new Uint8Array(rect.width * rect.height * 4);
              for (let y = 0; y < rect.height; y++)
                bytes.set(
                  png.data.subarray(
                    ((rect.y + y) * png.width + rect.x) * 4,
                    ((rect.y + y) * png.width + rect.x + rect.width) * 4,
                  ),
                  y * rect.width * 4,
                );
              return bytes;
            };
            // CoreText darkens CFF stems; tiny-skia outlines do not. Ignore
            // antialiasing in these dense text crops while checking geometry.
            const changed = pixelmatch(
              crop(actual),
              crop(expected),
              null,
              rect.width,
              rect.height,
              { threshold: 0.1, includeAA: false },
            );
            expect(changed / (rect.width * rect.height), `typography zone ${rect.y}`).toBeLessThan(
              0.025,
            );
          }
      });
    }
  it('paints every layer of a faceted figure in each panel', async () => {
    const position = (field: string) => ({ field, type: 'quantitative' });
    const spec = {
      data: ['North', 'South'].flatMap((region, i) => [
        { region, x: 0, v: 10 + i * 20 },
        { region, x: 10, v: 20 + i * 20 },
      ]),
      encoding: {
        x: { ...position('x'), scale: { domain: [-5, 15] } },
        y: { ...position('v'), scale: { domain: [0, 50] } },
        facet: { field: 'region', type: 'nominal' },
      },
      layer: [
        { mark: { type: 'line', stroke: '#ff0000', strokeWidth: 6 } },
        { mark: { type: 'point', fill: '#0000ff', size: 9, opacity: 1 } },
      ],
      theme: { fonts: { family } },
    } as never;
    const svg = renderStaticSVG(spec, options);
    const image = decode(await renderStaticPNG(spec, options));
    const pixel = ([x, y]: number[]) => {
      const start = (Math.round(y) * image.width + Math.round(x)) * 4;
      return [...image.data.subarray(start, start + 3)];
    };
    const centers = [...svg.matchAll(/<circle[^>]*oc-mark-point[^>]*>/g)].map(([tag]) =>
      ['cx', 'cy'].map((name) => Number(tag.match(new RegExp(` ${name}="([^"]+)"`))![1])),
    );
    expect(centers).toHaveLength(4);
    expect(centers.map(pixel)).toEqual(Array(4).fill([0, 0, 255]));
    const between = [0, 2].map((i) =>
      centers[i].map((value, k) => (value + centers[i + 1][k]) / 2),
    );
    expect(between.map(pixel)).toEqual(Array(2).fill([255, 0, 0]));
  });
  it('draws a supplied distinctive face and variable weights rather than the default outlines', async () => {
    // Keep geometry and title placement fixed: only the requested outlines vary.
    const spec = {
      ...fixtures.line,
      theme: { fonts: { family }, chrome: { title: { fontWeight: 400 } } },
    };
    const regular = decode(await renderStaticPNG(spec, options));
    const bold = decode(
      await renderStaticPNG(
        { ...spec, theme: { ...spec.theme, chrome: { title: { fontWeight: 700 } } } },
        options,
      ),
    );
    const distinctive = decode(
      await renderStaticPNG(spec, {
        ...options,
        fonts: [{ family, data: data('Distinctive.ttf') }],
      }),
    );
    const otf = decode(
      await renderStaticPNG(spec, {
        ...options,
        fonts: [{ family, data: data('SourceSerif4-Regular.otf') }],
      }),
    );
    const title = (png: PNG) => png.data.subarray(0, png.width * 60 * 4);
    expect(title(bold).equals(title(regular))).toBe(false);
    expect(title(distinctive).equals(title(regular))).toBe(false);
    expect(title(otf).equals(title(regular))).toBe(false);
  });
  it('uses the resolved body family for layout regardless of supplied font order', async () => {
    const first = await renderStaticPNG(fixtures.families, options);
    const reordered = await renderStaticPNG(fixtures.families, {
      ...options,
      fonts: [...fonts].reverse(),
    });
    expect(Buffer.from(first).equals(Buffer.from(reordered))).toBe(true);
  });
  it('defaults to browser export scale 2 and rejects empty or corrupt fonts', async () => {
    const png = decode(await renderStaticPNG(fixtures.line, { width: 100, height: 100, fonts }));
    expect([png.width, png.height]).toEqual([200, 200]);
    await expect(renderStaticPNG(fixtures.line, { ...options, fonts: [] })).rejects.toThrow(
      StaticFontError,
    );
    await expect(
      renderStaticPNG(fixtures.line, {
        ...options,
        fonts: [{ family: 'Broken', data: new Uint8Array([1]) }],
      }),
    ).rejects.toMatchObject({ name: 'StaticFontError', family: 'Broken' });
  });
  it.each([
    0,
    -1,
    NaN,
    Infinity,
    '',
    null,
  ])('rejects invalid dimensions and scale: %s', async (value) => {
    for (const key of ['width', 'height', 'scale'])
      await expect(
        renderStaticPNG(fixtures.line, { ...options, [key]: value } as unknown as Parameters<
          typeof renderStaticPNG
        >[1]),
      ).rejects.toThrow(StaticPNGError);
  });
  it.each([
    { width: 0.001, height: 1 },
    { width: 40000, height: 1 },
    { width: 10000, height: 10000 },
    { width: 1e308, height: 1 },
  ])('rejects rounded-empty or excessive pixel dimensions: %j', async (size) => {
    await expect(renderStaticPNG(fixtures.line, { ...options, ...size })).rejects.toThrow(
      StaticPNGError,
    );
  });
  it('preserves the compiler error for rejected specs', async () => {
    const spec = { ...fixtures.line, data: [] };
    let expected: unknown;
    try {
      renderStaticSVG(spec);
    } catch (error) {
      expected = error;
    }
    expect(expected).toBeInstanceOf(Error);
    await expect(renderStaticPNG(spec, options)).rejects.toEqual(expected);
  });
});

// @vitest-environment node
import { readFileSync } from 'node:fs';
import { Resvg } from '@cf-wasm/resvg/node';
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { type Element, Window } from 'happy-dom';
import { expect, it, vi } from 'vitest';
import { renderStaticSVG } from '../static';
import { createFontMeasure, renderStaticPNG, type StaticFont } from '../static-png-entry';

const title = 'Year-over-year e-mail';
const titleSize = 23; // The default title at the repro's 400px viewport.
const unitsPerEm = 2048;
const fonts: StaticFont[] = [
  {
    family: 'Inter',
    weight: [100, 900],
    data: readFileSync(
      new URL('../__test-fixtures__/static-png/InterVariable.woff2', import.meta.url),
    ),
  },
];

// The hyphen is a rectangle. Its path uses absolute move and line commands.
function horizontalBounds(path: Element) {
  const x = Array.from((path.getAttribute('d') ?? '').matchAll(/[ML](-?\d+(?:\.\d+)?)/g), (m) =>
    Number(m[1]),
  );
  return [Math.min(...x), Math.max(...x)];
}

function translationX(element: Element | null) {
  return Number(element?.getAttribute('transform')?.match(/translate\(([^ ]+) /)?.[1]);
}

function lineSpec(weight: number): ChartSpec {
  return {
    mark: 'line',
    data: [
      { x: '-12', y: 1 },
      { x: '12 34', y: 2 },
      { x: 'COVID-19', y: 3 },
    ],
    encoding: { x: { field: 'x', type: 'ordinal' }, y: { field: 'y', type: 'quantitative' } },
    chrome: { title },
    theme: {
      fonts: { family: 'Inter' },
      chrome: { title: { fontWeight: weight, align: 'center' } },
    },
  };
}

async function outlinedSVG(spec: ChartSpec, height = 200) {
  // Inspect the geometry sent to the real rasterizer, before pixel rounding.
  const rasterize = vi.spyOn(Resvg, 'async');
  let svg: string | Uint8Array | undefined;
  try {
    await renderStaticPNG(spec, { width: 400, height, scale: 2, fonts });
    svg = rasterize.mock.lastCall?.[0];
  } finally {
    rasterize.mockRestore();
  }
  expect(typeof svg).toBe('string');
  const { DOMParser } = new Window();
  return new DOMParser().parseFromString(String(svg), 'image/svg+xml');
}

// FontTools static instances at opsz 23, shaped by HarfBuzz with proportional
// punctuation. The live SVG is covered separately in chrome-numerals.spec.ts.
it.each([
  { weight: 400, left: 129, right: [128, 118, 128], proportionalWidth: 227.798828125 },
  { weight: 600, left: 129, right: [129, 112, 129], proportionalWidth: 235.98583984375 },
])('draws proportional title hyphens at weight $weight', async ({
  weight,
  left,
  right,
  proportionalWidth,
}) => {
  const spec = lineSpec(weight);
  const { DOMParser } = new Window();
  const svg = renderStaticSVG(spec, { width: 400, height: 200 });
  const standalone = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(standalone.querySelector('.oc-title')?.getAttribute('style')).toContain(
    'font-variant-numeric: normal',
  );
  const outlined = await outlinedSVG(spec);
  const paths = outlined.querySelectorAll('[data-chrome-key="title"] path');
  const tracking = Number(
    outlined
      .querySelector('[data-chrome-key="title"]')
      ?.getAttribute('letter-spacing')
      ?.replace('em', ''),
  );
  const factor = titleSize / unitsPerEm;
  const gaps = [4, 9, 16].map((i) => {
    const [inkLeft, inkRight] = horizontalBounds(paths[i]);
    const penAdvance = (translationX(paths[i + 1]) - translationX(paths[i])) / factor;
    return [inkLeft, penAdvance - tracking * unitsPerEm - inkRight];
  });
  const tolerance = unitsPerEm / 1000;
  gaps.forEach(([actualLeft, actualRight], i) => {
    expect(Math.abs(actualLeft - left), `hyphen ${i + 1} left gap`).toBeLessThanOrEqual(tolerance);
    expect(Math.abs(actualRight - right[i]), `hyphen ${i + 1} right gap`).toBeLessThanOrEqual(
      tolerance,
    );
  });

  // The centered title's offset exposes the full drawn advance, with CSS tracking.
  const drawnWidth =
    -2 * translationX(paths[0].parentElement) - tracking * titleSize * title.length;
  const measuredWidth = createFontMeasure(fonts)(title, titleSize, weight).width;
  expect(Math.abs(drawnWidth - measuredWidth)).toBeLessThan(tolerance * factor);
  expect(Math.abs(drawnWidth - proportionalWidth)).toBeLessThan(1);
});

it.each([
  { text: '-12', tabularAdvance: 3984 },
  { text: '12 34', tabularAdvance: 5862 },
  { text: 'COVID-19', tabularAdvance: 10418 },
])('draws and measures axis tick "$text" with tabular advances', async ({
  text,
  tabularAdvance,
}) => {
  const outlined = await outlinedSVG(lineSpec(600));
  const paths = outlined.querySelectorAll(`.oc-axis-tick[data-tick-key="${text}"] path`);
  const size = 13;
  const drawnWidth = -2 * translationX(paths[0].parentElement);
  const measure = createFontMeasure(fonts);
  const measured = measure(text, size, 400, 'Inter', 'tabular-nums');
  const expectedWidth = (tabularAdvance * size) / unitsPerEm;
  expect(drawnWidth).toBeCloseTo(expectedWidth, 5);
  expect(measured.width).toBeCloseTo(drawnWidth, 5);
  expect(Reflect.apply(measure, undefined, [text, size, 400, 'Inter', 'invalid'])).toEqual(
    measure(text, size, 400, 'Inter'),
  );
});

const numericAxisLabel = '-12 -12 -12';
const numericTitle = '-12 -12 -12 -12 -12 -12 -12 -12';
function numericBarSpec(): ChartSpec {
  return {
    ...lineSpec(600),
    mark: 'bar',
    data: [
      { x: 1, y: numericAxisLabel },
      { x: 2, y: '-12' },
    ],
    encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'ordinal' } },
    chrome: { title: numericTitle },
  };
}

it('reserves one title line and leaves room for a tabular axis label in PNG', async () => {
  const spec = numericBarSpec();
  const outlined = await outlinedSVG(spec);
  const shortTitle = await outlinedSVG({ ...spec, chrome: { title: '-12' } });
  const plotTop = (root: Awaited<ReturnType<typeof outlinedSVG>>) =>
    Number(root.querySelector('clipPath[id*="oc-clip"] rect')?.getAttribute('y'));
  expect(plotTop(shortTitle)).toBeGreaterThan(0);
  expect(plotTop(outlined)).toBe(plotTop(shortTitle));

  const titlePaths = Array.from(outlined.querySelectorAll('.oc-title path'));
  const baselines = new Set(
    titlePaths.map(
      (path) => path.getAttribute('transform')?.match(/translate\([^ ]+ ([^)]+)/)?.[1],
    ),
  );
  expect(baselines.size).toBe(1);
  const tick = outlined.querySelector(`.oc-axis-tick[data-tick-key="${numericAxisLabel}"] > g`);
  const leftEdge = translationX(tick) + translationX(tick?.querySelector('path') ?? null);
  expect(leftEdge).toBeGreaterThanOrEqual(0);
});

it('leaves room for a tabular axis label in standalone SVG with createFontMeasure', () => {
  const measureText = createFontMeasure(fonts);
  const svg = renderStaticSVG(numericBarSpec(), { width: 400, height: 200, measureText });
  const { DOMParser } = new Window();
  const standalone = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const tick = standalone.querySelector(`.oc-axis-tick[data-tick-key="${numericAxisLabel}"]`);
  expect(tick?.textContent).toBe(numericAxisLabel);
  expect(tick?.getAttribute('text-anchor')).toBe('end');
  const drawnWidth = measureText(numericAxisLabel, 12, 400, 'Inter', 'tabular-nums').width;
  expect(Number(tick?.getAttribute('x')) - drawnWidth).toBeGreaterThanOrEqual(0);
});

it('positions the accent dot beside a right-aligned numeric eyebrow', async () => {
  const text = '-12 -12';
  const spec = lineSpec(600);
  const outlined = await outlinedSVG(
    {
      ...spec,
      chrome: { ...spec.chrome, eyebrow: { text, style: { fontSize: 11, fontWeight: 500 } } },
      theme: {
        ...spec.theme,
        chrome: { ...spec.theme?.chrome, eyebrow: { align: 'right' } },
      },
    },
    400,
  );
  const dot = outlined.querySelector('.oc-eyebrow-dot');
  const rightEdge = Number(dot?.getAttribute('cx')) + Number(dot?.getAttribute('r'));
  const eyebrow = outlined.querySelector('.oc-eyebrow');
  const anchor = Number(eyebrow?.getAttribute('x'));
  const width = createFontMeasure(fonts)(text, 11, 500, 'Inter', 'normal', 11 * 0.08).width;
  expect(rightEdge).toBeCloseTo(anchor - width - 8, 2);
});

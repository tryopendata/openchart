// @vitest-environment node
import { readFileSync } from 'node:fs';
import { Resvg } from '@cf-wasm/resvg/node';
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { type Element, Window } from 'happy-dom';
import { expect, it, vi } from 'vitest';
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

// Side bearings in raw font units from FontTools static instances of the fixture
// at opsz 23 and each weight, shaped by HarfBuzz with proportional punctuation.
// The browser advances are Chromium canvas measurements with the same font bytes.
it.each([
  { weight: 400, left: 129, right: [128, 118, 128], browserWidth: 227.76513671875 },
  { weight: 600, left: 129, right: [129, 112, 129], browserWidth: 235.9759063720703 },
])('draws proportional title hyphens at weight $weight', async ({
  weight,
  left,
  right,
  browserWidth,
}) => {
  const spec: ChartSpec = {
    mark: 'line',
    data: [
      { x: 'a', y: 1 },
      { x: 'b', y: 2 },
    ],
    encoding: { x: { field: 'x', type: 'ordinal' }, y: { field: 'y', type: 'quantitative' } },
    chrome: { title },
    theme: {
      fonts: { family: 'Inter' },
      chrome: { title: { fontWeight: weight, align: 'center' } },
    },
  };

  // Inspect the geometry sent to the real rasterizer, before pixel rounding.
  const rasterize = vi.spyOn(Resvg, 'async');
  let svg: string | Uint8Array | undefined;
  try {
    await renderStaticPNG(spec, { width: 400, height: 200, scale: 2, fonts });
    svg = rasterize.mock.lastCall?.[0];
  } finally {
    rasterize.mockRestore();
  }
  expect(typeof svg).toBe('string');
  const { DOMParser } = new Window();
  const outlined = new DOMParser().parseFromString(String(svg), 'image/svg+xml');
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
  expect(Math.abs(drawnWidth - browserWidth)).toBeLessThan(1);
});

/**
 * Shared harness for the race GIF export suites. The gifenc encoder is faked at the package
 * boundary (each suite routes its `vi.mock('gifenc')` to these fakes), and the SVG rasterizer is
 * replaced with a DOMParser that keeps each frame for inspection and a canvas that reports pixels.
 * Each suite calls `useRaceExport()` at file scope.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RaceSpec } from '@opendata-ai/openchart-core';
import type { GifencEncoder } from 'gifenc';
import { afterEach, beforeEach, type Mock, vi } from 'vitest';
import * as svgExport from '../../export';
import { createRace, type RaceInstance } from '../../race-mount';

/** The gifenc encoder methods the shared frame encoder calls. */
export const encoder: {
  writeFrame: Mock<GifencEncoder['writeFrame']>;
  finish: Mock<GifencEncoder['finish']>;
  bytes: Mock<GifencEncoder['bytes']>;
  bytesView: Mock<GifencEncoder['bytesView']>;
} = {
  writeFrame: vi.fn<GifencEncoder['writeFrame']>(),
  finish: vi.fn(),
  bytes: vi.fn<GifencEncoder['bytes']>(() => new Uint8Array([71, 73, 70, 56, 57, 97])),
  bytesView: vi.fn<GifencEncoder['bytesView']>(() => new Uint8Array([71, 73, 70, 56, 57, 97])),
};
export const quantize: Mock<() => number[][]> = vi.fn(() => [
  [0, 0, 0],
  [255, 255, 255],
]);
export const applyPalette: Mock<typeof import('gifenc').applyPalette> = vi.fn<
  typeof import('gifenc').applyPalette
>(() => new Uint8Array(4));

export const options = { width: 360, height: 276 };
export const raceCSS = readFileSync(
  resolve(import.meta.dirname, '../../../../core/src/styles/race.css'),
  'utf8',
);
// happy-dom does not parse @layer blocks. Feed its CSSOM the actual rules within the layer.
export const tokenCSS = readFileSync(
  resolve(import.meta.dirname, '../../../../core/src/styles/tokens.css'),
  'utf8',
);
export const tokenRules = tokenCSS.slice(tokenCSS.indexOf('{') + 1, tokenCSS.lastIndexOf('}'));
export const raceRules = raceCSS.slice(raceCSS.indexOf('{') + 1, raceCSS.lastIndexOf('}'));
export const spec: RaceSpec = {
  type: 'race',
  mark: 'bar',
  width: options.width,
  height: options.height + 44,
  data: [
    { name: 'A', year: 2022, value: 40 },
    { name: 'B', year: 2022, value: 10 },
    { name: 'A', year: 2023, value: 50 },
    { name: 'B', year: 2023, value: 90 },
    { name: 'A', year: 2024, value: 80 },
    { name: 'B', year: 2024, value: 100 },
  ],
  encoding: { time: { field: 'year' }, key: { field: 'name' }, value: { field: 'value' } },
  chrome: { title: 'Annual standings' },
  race: { top: 2, step: 500, autoplay: false, holdEnd: 250, swap: 0 },
};

export let host: HTMLDivElement;
let race: RaceInstance | undefined;
export let frames: SVGSVGElement[];
export let backgrounds: CanvasRenderingContext2D['fillStyle'][];

export function mount(candidate = spec) {
  race = createRace(host, candidate, { autoResize: false });
  return race;
}

export function canvasFrame(
  document: Document,
  prepare?: Parameters<typeof svgExport.rasterizeSVGToCanvas>[4],
  pixels = new Uint8ClampedArray(16),
  width = 2,
  height = 2,
) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  // Supply the pixel readback and background painter that happy-dom lacks.
  const painter = {
    fillStyle: '',
    fillRect() {},
    getImageData: () => ({ data: pixels }),
  };
  Object.defineProperty(canvas, 'getContext', { value: () => painter });
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Expected a test canvas context');
  if (prepare) {
    prepare(ctx, canvas);
    backgrounds.push(ctx.fillStyle);
  }
  return canvas;
}

/**
 * Registers the per-test host, rasterizer fake and mock reset, and their teardown, at file scope.
 * A suite that creates races directly passes `release` to destroy them before the host goes.
 */
export function useRaceExport(release?: () => void) {
  beforeEach(() => {
    vi.clearAllMocks();
    frames = [];
    backgrounds = [];
    host = document.createElement('div');
    document.body.append(host);
    vi.spyOn(svgExport, 'rasterizeSVGToCanvas').mockImplementation(
      async (svg, _w, _h, _dpi, prepare) => {
        // Parse the serialized SVG at the raster boundary, before any canvas work.
        const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
        const frame = parsed.querySelector('svg');
        if (!frame) throw new Error('Expected an SVG frame');
        if (_h === 1 && _dpi === 1) {
          const pixels = Array.from(frame.querySelectorAll('rect[fill]')).flatMap((swatch) => {
            const fill = swatch.getAttribute('fill') ?? '';
            const channels = fill.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i)?.slice(1);
            return channels ? [...channels.map((channel) => parseInt(channel, 16)), 255] : [];
          });
          return canvasFrame(document, undefined, Uint8ClampedArray.from(pixels));
        }
        frames.push(frame);
        return canvasFrame(document, prepare);
      },
    );
  });

  afterEach(() => {
    race?.destroy();
    race = undefined;
    release?.();
    host.remove();
    vi.restoreAllMocks();
  });
}

export function frameDelays() {
  return encoder.writeFrame.mock.calls.map(([, , , frame]) => frame?.delay);
}

export function cssRules(css: string): CSSStyleRule[] {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return Array.from(sheet.cssRules).filter((rule) => rule instanceof CSSStyleRule);
}

export function pauseNextRaster() {
  let start!: () => void;
  let release!: () => void;
  const started = new Promise<void>((resolve) => {
    start = resolve;
  });
  const paused = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.mocked(svgExport.rasterizeSVGToCanvas).mockImplementationOnce(async () => {
    start();
    await paused;
    return canvasFrame(document);
  });
  return { started, release };
}

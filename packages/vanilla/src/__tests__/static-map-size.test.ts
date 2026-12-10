import type { GeoMapSpec, TileMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  boxFeature,
  collection,
  STATES,
} from '../../../engine/src/geo/__tests__/fixtures/geojson-regions';
import { renderStaticSVG } from '../static';

function parseViewBox(svgText: string): { width: number; height: number } {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const svg = doc.querySelector('svg');
  expect(svg).not.toBeNull();
  const viewBox = svg!.getAttribute('viewBox');
  expect(viewBox).toBeTruthy();
  const [, , width, height] = viewBox!.split(/\s+/).map(Number);
  return { width, height };
}

function geoSpec(extra: Record<string, unknown> = {}): GeoMapSpec {
  return {
    type: 'map',
    geo: {
      features: collection(...STATES.map((box) => boxFeature(box, true))),
      projection: 'mercator',
    },
    data: STATES.map(({ id }, index) => ({ id, value: (index + 1) * 10 })),
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
    chrome: { title: 'States' },
    ...extra,
  } as GeoMapSpec;
}

function tileSpec(extra: Record<string, unknown> = {}): TileMapSpec {
  return {
    type: 'tilemap',
    data: { CA: 5.4, TX: 4.1, NY: 4.5, FL: 3.3, IL: 4.6 },
    chrome: { title: 'US Tile Map' },
    ...extra,
  } as TileMapSpec;
}

describe('renderStaticSVG with map and tile map width/height/chromeLayout', () => {
  it('Test 9: static export of a geo map honors spec.height and spec.width', () => {
    const heightOnly = renderStaticSVG(geoSpec({ height: 700 }));
    expect(parseViewBox(heightOnly)).toEqual({ width: 640, height: 700 });

    const overrideOpts = renderStaticSVG(geoSpec({ height: 700 }), { width: 800, height: 500 });
    expect(parseViewBox(overrideOpts)).toEqual({ width: 800, height: 700 });

    const fixedBoth = renderStaticSVG(geoSpec({ width: 600, height: 700 }), {
      width: 800,
      height: 500,
    });
    expect(parseViewBox(fixedBoth)).toEqual({ width: 600, height: 700 });
    const doc = new DOMParser().parseFromString(fixedBoth, 'image/svg+xml');
    const bg = doc.querySelector('rect[aria-hidden="true"]');
    expect(bg?.getAttribute('width')).toBe('600');
    expect(bg?.getAttribute('height')).toBe('700');

    const grow = renderStaticSVG(geoSpec({ height: 700, chromeLayout: 'grow' }));
    expect(parseViewBox(grow).height).toBeGreaterThan(700);
  });

  it('Test 9b: static export of a tile map honors spec.height and spec.width', () => {
    const heightOnly = renderStaticSVG(tileSpec({ height: 700 }));
    expect(parseViewBox(heightOnly)).toEqual({ width: 640, height: 700 });

    const fixedBoth = renderStaticSVG(tileSpec({ width: 600, height: 700 }), {
      width: 800,
      height: 500,
    });
    expect(parseViewBox(fixedBoth)).toEqual({ width: 600, height: 700 });

    const grow = renderStaticSVG(tileSpec({ height: 700, chromeLayout: 'grow' }));
    expect(parseViewBox(grow).height).toBeGreaterThan(700);
  });

  it('keeps option dimensions when spec omits width and height', () => {
    const svg = renderStaticSVG(geoSpec(), { width: 720, height: 460 });
    expect(parseViewBox(svg)).toEqual({ width: 720, height: 460 });
  });
});

import type {
  CompileOptions,
  DesignDiagnostic,
  GeoMapSpec,
  TileMapSpec,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileGeoMap, compileTileMap } from '../compile';
import { validateSpec } from '../compiler/validate';
import { boxFeature, collection, STATES } from '../geo/__tests__/fixtures/geojson-regions';
import { compileGeoMapFrame } from '../geo/compile-geo-map';
import { MIN_GEO_MAP_HEIGHT } from '../geo/layout';
import { compileChartPlayback } from '../playback/chart-playback';
import {
  compileGeoMapAtPlayhead,
  compileGeoMapPlayback,
  compileTileMapAtPlayhead,
  compileTileMapPlayback,
} from '../playback/map-playback';
import { compileTileMapFrame } from '../tilemap/compile-tilemap';

const measureText: NonNullable<CompileOptions['measureText']> = (text, fontSize) => ({
  width: text.length * fontSize * 0.6,
  height: fontSize,
});

const OPTS: CompileOptions = { width: 800, height: 500, measureText };

function baseGeoMapSpec(extra: Record<string, unknown> = {}): GeoMapSpec {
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
    chrome: { title: 'States', source: 'Test source' },
    ...extra,
  } as GeoMapSpec;
}

function baseTileMapSpec(extra: Record<string, unknown> = {}): TileMapSpec {
  return {
    type: 'tilemap',
    data: { CA: 5.4, TX: 4.1, NY: 4.5, FL: 3.3, IL: 4.6 },
    chrome: { title: 'US Tile Map', source: 'Test source' },
    ...extra,
  } as TileMapSpec;
}

/**
 * Serialize a layout for the baseline snapshot. Numbers are rounded to 1e-6 px: projection
 * math differs in the last float digits between platforms (macOS vs Linux CI), which is
 * noise, not a layout change.
 */
function serializeLayout(layout: unknown): string {
  return JSON.stringify(layout, (_key, value) => {
    if (value instanceof Map) return [...value.entries()];
    if (typeof value === 'function') return '[fn]';
    if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value * 1e6) / 1e6;
    return value;
  });
}

describe('GeoMapSpec width, height, and chromeLayout', () => {
  it('Test 1: height: 900 overrides 800x500 options for default, subtract, and grow chromeLayout', () => {
    const omitted = compileGeoMap(baseGeoMapSpec({ height: 900 }), OPTS);
    const subtract = compileGeoMap(baseGeoMapSpec({ height: 900, chromeLayout: 'subtract' }), OPTS);
    const grow = compileGeoMap(baseGeoMapSpec({ height: 900, chromeLayout: 'grow' }), OPTS);

    expect(omitted.width).toBe(800);
    expect(omitted.height).toBe(900);
    expect(subtract.width).toBe(800);
    expect(subtract.height).toBe(900);

    // 'grow' keeps the 900px budget for the map body and adds measured chrome on top.
    expect(grow.chrome.title).toBeDefined();
    const titleMeasuredHeight = measureText(
      grow.chrome.title!.text,
      grow.chrome.title!.style.fontSize,
    ).height;
    expect(grow.chrome.topHeight).toBeGreaterThanOrEqual(titleMeasuredHeight);
    expect(grow.chrome.bottomHeight).toBeGreaterThan(0);
    expect(grow.height).toBe(900 + grow.chrome.topHeight + grow.chrome.bottomHeight);
    expect(grow.height).toBeGreaterThanOrEqual(
      900 + titleMeasuredHeight + grow.chrome.bottomHeight,
    );
  });

  it('Test 1b: compileGeoMapFrame honors spec height and width directly', () => {
    const layout = compileGeoMapFrame(baseGeoMapSpec({ width: 640, height: 900 }), OPTS);
    expect(layout.width).toBe(640);
    expect(layout.height).toBe(900);
  });

  it('Test 2: projected feature bounds fit inside the plot area and are centred on the short axis without stretching', () => {
    const base = compileGeoMap(baseGeoMapSpec({ height: 500 }), OPTS);
    const tall = compileGeoMap(baseGeoMapSpec({ height: 900 }), OPTS);

    expect(tall.height).toBe(900);
    expect(tall.features.length).toBe(STATES.length);

    const unionBounds = (features: typeof tall.features) => {
      let minX = Number.POSITIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const f of features) {
        minX = Math.min(minX, f.bounds.x);
        minY = Math.min(minY, f.bounds.y);
        maxX = Math.max(maxX, f.bounds.x + f.bounds.width);
        maxY = Math.max(maxY, f.bounds.y + f.bounds.height);
      }
      return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
    };

    const baseBounds = unionBounds(base.features);
    const tallBounds = unionBounds(tall.features);

    // Features must fit within map-local [0, area.width] x [0, area.height].
    expect(tallBounds.minX).toBeGreaterThanOrEqual(-0.5);
    expect(tallBounds.minY).toBeGreaterThanOrEqual(-0.5);
    expect(tallBounds.maxX).toBeLessThanOrEqual(tall.area.width + 0.5);
    expect(tallBounds.maxY).toBeLessThanOrEqual(tall.area.height + 0.5);

    // STATES span ~20 deg lon x 4 deg lat (wide band), so in an 800x900 box
    // the vertical axis is the padded short axis: even padding top & bottom
    // (d3-geo Mercator adaptive resampling shifts arc midpoints by ~1.5px at
    // high zoom, so tolerance is 4px out of >200px gaps), and aspect ratio
    // preserved (not stretched to fill 900px height).
    const topGap = tallBounds.minY;
    const bottomGap = tall.area.height - tallBounds.maxY;
    expect(topGap).toBeGreaterThan(200);
    expect(bottomGap).toBeGreaterThan(200);
    expect(Math.abs(topGap - bottomGap)).toBeLessThanOrEqual(4);
    expect(tallBounds.width / tallBounds.height).toBeCloseTo(
      baseBounds.width / baseBounds.height,
      2,
    );

    // Conversely, a very wide, short box pads evenly on the horizontal axis.
    const wide = compileGeoMap(baseGeoMapSpec({ width: 1200, height: 220 }), OPTS);
    const wideBounds = unionBounds(wide.features);
    const leftGap = wideBounds.minX;
    const rightGap = wide.area.width - wideBounds.maxX;
    expect(leftGap).toBeGreaterThan(50);
    expect(rightGap).toBeGreaterThan(50);
    expect(Math.abs(leftGap - rightGap)).toBeLessThanOrEqual(4);
  });

  it('Test 3: width: 600, height: 640 wins over any options size; partial size keeps the other option', () => {
    for (const opts of [
      { width: 800, height: 500, measureText },
      { width: 1200, height: 300, measureText },
    ]) {
      const both = compileGeoMap(baseGeoMapSpec({ width: 600, height: 640 }), opts);
      expect(both.width).toBe(600);
      expect(both.height).toBe(640);
    }

    const widthOnly = compileGeoMap(baseGeoMapSpec({ width: 600 }), OPTS);
    expect(widthOnly.width).toBe(600);
    expect(widthOnly.height).toBeCloseTo(500, 10);

    const heightOnly = compileGeoMap(baseGeoMapSpec({ height: 640 }), OPTS);
    expect(heightOnly.width).toBe(800);
    expect(heightOnly.height).toBeCloseTo(640, 10);
  });

  it('handles height below MIN_GEO_MAP_HEIGHT with chrome-fallback diagnostic, not a validation error', () => {
    const smallHeight = MIN_GEO_MAP_HEIGHT - 10;
    const spec = baseGeoMapSpec({ height: smallHeight });
    expect(validateSpec(spec).valid).toBe(true);

    const specDiagnostics: DesignDiagnostic[] = [];
    compileGeoMap(spec, { ...OPTS, onDiagnostic: (d) => specDiagnostics.push(d) });

    const hostDiagnostics: DesignDiagnostic[] = [];
    compileGeoMap(baseGeoMapSpec(), {
      ...OPTS,
      height: smallHeight,
      onDiagnostic: (d) => hostDiagnostics.push(d),
    });

    expect(specDiagnostics.some((d) => d.code === 'MAP_CHROME_REDUCED')).toBe(true);
    expect(specDiagnostics.map((d) => d.code)).toEqual(hostDiagnostics.map((d) => d.code));
  });

  it('matches chart behavior for unknown chromeLayout: "sideways"', () => {
    const chartSpec = {
      mark: 'bar' as const,
      data: [{ a: 'x', b: 10 }],
      encoding: {
        x: { field: 'a', type: 'nominal' as const },
        y: { field: 'b', type: 'quantitative' as const },
      },
      chrome: { title: 'Chart' },
      height: 600,
    };
    const chartSidewaysValidation = validateSpec({ ...chartSpec, chromeLayout: 'sideways' });
    const mapSidewaysValidation = validateSpec(
      baseGeoMapSpec({ height: 900, chromeLayout: 'sideways' }),
    );
    expect(mapSidewaysValidation.valid).toBe(chartSidewaysValidation.valid);

    const chartOmitted = compileChart(chartSpec, OPTS);
    const chartSideways = compileChart({ ...chartSpec, chromeLayout: 'sideways' } as never, OPTS);
    expect(chartSideways.dimensions.height).toBe(chartOmitted.dimensions.height);

    const mapOmitted = compileGeoMap(baseGeoMapSpec({ height: 900 }), OPTS);
    const mapSideways = compileGeoMap(
      baseGeoMapSpec({ height: 900, chromeLayout: 'sideways' }),
      OPTS,
    );
    expect(mapSideways.height).toBe(900);
    expect(mapSideways.height).toBe(mapOmitted.height);
  });
});

describe('TileMapSpec width, height, and chromeLayout', () => {
  it('Test 4: height: 900 returns 900, square tiles, and grid centred vertically and horizontally', () => {
    const tall = compileTileMap(baseTileMapSpec({ height: 900 }), OPTS);
    const medium = compileTileMap(baseTileMapSpec({ height: 700 }), OPTS);

    expect(tall.width).toBe(800);
    expect(tall.height).toBe(900);

    // Tiles stay square and width-constrained: extra height is padding, not taller tiles.
    const tileSizes = new Set(tall.tiles.map((t) => t.size));
    expect(tileSizes.size).toBe(1);
    const tileSize = tall.tiles[0].size;
    expect(tileSize).toBe(medium.tiles[0].size);

    const minX = Math.min(...tall.tiles.map((t) => t.x));
    const minY = Math.min(...tall.tiles.map((t) => t.y));
    const maxY = Math.max(...tall.tiles.map((t) => t.y + t.size));

    // Horizontal centring of the 12-column grid (US_STATE_TILES occupies cols 0..10
    // inside the fixed 12-column grid with 5px gaps).
    const gridWidth = tileSize * 12 + 5 * 11;
    const leftGap = minX - tall.area.x;
    const rightGap = tall.area.x + tall.area.width - (minX + gridWidth);
    expect(Math.abs(leftGap - rightGap)).toBeLessThanOrEqual(1);

    // Vertical centring: grid + legend block centred inside area.
    const legendTotalHeight = tall.gradientLegend ? 10 + 6 + 14 : 0;
    const legendGap = tall.gradientLegend ? 8 : 0;
    const topGap = minY - tall.area.y;
    const bottomGap = tall.area.y + tall.area.height - (maxY + legendGap + legendTotalHeight);
    expect(topGap).toBeGreaterThan(50);
    expect(bottomGap).toBeGreaterThan(50);
    expect(Math.abs(topGap - bottomGap)).toBeLessThanOrEqual(1);

    // Without a legend, the grid itself is centred symmetrically inside area.
    const noLegend = compileTileMap(
      baseTileMapSpec({ height: 900, legend: { show: false } }),
      OPTS,
    );
    expect(noLegend.height).toBe(900);
    const nlMinY = Math.min(...noLegend.tiles.map((t) => t.y));
    const nlMaxY = Math.max(...noLegend.tiles.map((t) => t.y + t.size));
    const nlTopGap = nlMinY - noLegend.area.y;
    const nlBottomGap = noLegend.area.y + noLegend.area.height - nlMaxY;
    expect(nlTopGap).toBeGreaterThan(50);
    expect(Math.abs(nlTopGap - nlBottomGap)).toBeLessThanOrEqual(1);
  });

  it('Test 4b: categorical tile map honors height: 900 and centres its grid', () => {
    const spec: TileMapSpec = {
      type: 'tilemap',
      data: { CA: 'high', TX: 'low', NY: 'medium', FL: 'high' },
      chrome: { title: 'Categorical Tile Map', source: 'Test source' },
      height: 900,
    } as TileMapSpec;

    const layout = compileTileMap(spec, OPTS);
    expect(layout.height).toBe(900);
    const minY = Math.min(...layout.tiles.map((t) => t.y));
    const maxY = Math.max(...layout.tiles.map((t) => t.y + t.size));
    const legendHeight = layout.categoricalLegend?.bounds.height ?? 0;
    const legendGap = layout.categoricalLegend ? 8 : 0;
    const topGap = minY - layout.area.y;
    const bottomGap = layout.area.y + layout.area.height - (maxY + legendGap + legendHeight);
    expect(topGap).toBeGreaterThan(50);
    expect(Math.abs(topGap - bottomGap)).toBeLessThanOrEqual(1);
  });

  it('Test 4c: tile map supports chromeLayout default, subtract, grow, and sideways, plus width/height overrides', () => {
    const omitted = compileTileMap(baseTileMapSpec({ height: 900 }), OPTS);
    const subtract = compileTileMap(
      baseTileMapSpec({ height: 900, chromeLayout: 'subtract' }),
      OPTS,
    );
    const grow = compileTileMap(baseTileMapSpec({ height: 900, chromeLayout: 'grow' }), OPTS);
    const sideways = compileTileMap(
      baseTileMapSpec({ height: 900, chromeLayout: 'sideways' }),
      OPTS,
    );

    expect(omitted.height).toBe(900);
    expect(subtract.height).toBe(900);
    expect(sideways.height).toBe(omitted.height);
    expect(validateSpec(baseTileMapSpec({ height: 900, chromeLayout: 'sideways' })).valid).toBe(
      true,
    );

    const titleMeasuredHeight = measureText(
      grow.chrome.title!.text,
      grow.chrome.title!.style.fontSize,
    ).height;
    expect(grow.chrome.topHeight).toBeGreaterThanOrEqual(titleMeasuredHeight);
    expect(grow.height).toBe(900 + grow.chrome.topHeight + grow.chrome.bottomHeight);

    const both = compileTileMap(baseTileMapSpec({ width: 600, height: 640 }), OPTS);
    expect(both.width).toBe(600);
    expect(both.height).toBe(640);

    const widthOnly = compileTileMap(baseTileMapSpec({ width: 600 }), OPTS);
    expect(widthOnly.width).toBe(600);
    expect(widthOnly.height).toBeLessThanOrEqual(OPTS.height);

    const frame = compileTileMapFrame(baseTileMapSpec({ width: 620, height: 820 }), OPTS);
    expect(frame.width).toBe(620);
    expect(frame.height).toBe(820);
  });
});

describe('Test 5: width and height validation for maps and tile maps', () => {
  const invalidValues: Array<[string, unknown]> = [
    ['0', 0],
    ['-1', -1],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['"tall"', 'tall'],
  ];

  for (const field of ['width', 'height'] as const) {
    it.each(
      invalidValues,
    )(`rejects ${field}: %s on both map and tilemap with shared wording`, (_label, bad) => {
      const geoResult = validateSpec(baseGeoMapSpec({ [field]: bad }));
      const tileResult = validateSpec(baseTileMapSpec({ [field]: bad }));

      expect(geoResult.valid).toBe(false);
      expect(tileResult.valid).toBe(false);

      const geoErr = geoResult.errors.find((e) => e.path === `/${field}`);
      const tileErr = tileResult.errors.find((e) => e.path === `/${field}`);

      expect(geoErr).toBeDefined();
      expect(tileErr).toBeDefined();
      expect(geoErr!.message).toBe(
        `Spec error: ${field} must be a positive finite number (received ${typeof bad === 'number' ? String(bad) : JSON.stringify(bad)})`,
      );
      expect(tileErr!.message).toBe(geoErr!.message);
      expect(tileErr!.code).toBe(geoErr!.code);
      expect(tileErr!.suggestion).toBe(geoErr!.suggestion);

      expect(() => compileGeoMap(baseGeoMapSpec({ [field]: bad }), OPTS)).toThrow(`/${field}`);
      expect(() => compileTileMap(baseTileMapSpec({ [field]: bad }), OPTS)).toThrow(`/${field}`);
    });
  }
});

describe('Test 6: playback maps and tile maps honor spec width/height with chart strip convention', () => {
  const timedGeoSpec = (extra: Record<string, unknown> = {}): GeoMapSpec =>
    ({
      type: 'map',
      geo: {
        features: collection(...STATES.map((box) => boxFeature(box, true))),
        projection: 'mercator',
      },
      data: [
        { id: 'CO', year: '2020-01-01', value: 10 },
        { id: 'KS', year: '2020-01-01', value: 20 },
        { id: 'MO', year: '2020-01-01', value: 30 },
        { id: 'CO', year: '2021-01-01', value: 15 },
        { id: 'KS', year: '2021-01-01', value: 25 },
        { id: 'MO', year: '2021-01-01', value: 35 },
      ],
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: { field: 'value', type: 'quantitative' },
        time: { field: 'year', type: 'temporal' },
      },
      chrome: { title: 'Timed Map' },
      ...extra,
    }) as GeoMapSpec;

  const timedTileSpec = (extra: Record<string, unknown> = {}): TileMapSpec =>
    ({
      type: 'tilemap',
      data: [
        { state: 'CA', year: '2020-01-01', value: 10 },
        { state: 'TX', year: '2020-01-01', value: 20 },
        { state: 'CA', year: '2021-01-01', value: 15 },
        { state: 'TX', year: '2021-01-01', value: 25 },
      ],
      encoding: {
        state: { field: 'state', type: 'nominal' },
        value: { field: 'value', type: 'quantitative' },
        time: { field: 'year', type: 'temporal' },
      },
      chrome: { title: 'Timed Tile Map' },
      ...extra,
    }) as TileMapSpec;

  it('spec.height sets the compiled SVG height (excluding the mount controls strip), matching chart playback', () => {
    const chartPlayback = compileChartPlayback(
      {
        mark: 'bar',
        data: [
          { name: 'A', year: '2020-01-01', value: 10 },
          { name: 'B', year: '2020-01-01', value: 20 },
          { name: 'A', year: '2021-01-01', value: 15 },
          { name: 'B', year: '2021-01-01', value: 25 },
        ],
        encoding: {
          y: { field: 'name', type: 'nominal' },
          x: { field: 'value', type: 'quantitative' },
          time: { field: 'year', type: 'temporal' },
        },
        height: 900,
      },
      OPTS,
    );
    expect(chartPlayback.base.dimensions.height).toBe(900);

    // Geo map playback: compileGeoMap, compileGeoMapAtPlayhead, compileGeoMapPlayback.
    const geoAtPlayhead = compileGeoMap(timedGeoSpec({ width: 640, height: 900 }), OPTS);
    expect(geoAtPlayhead.width).toBe(640);
    expect(geoAtPlayhead.height).toBe(900);

    const geoDirectPlayhead = compileGeoMapAtPlayhead(
      timedGeoSpec({ width: 640, height: 900 }),
      OPTS,
    );
    expect(geoDirectPlayhead.width).toBe(640);
    expect(geoDirectPlayhead.height).toBe(900);

    const geoPlayback = compileGeoMapPlayback(timedGeoSpec({ width: 640, height: 900 }), OPTS);
    expect(geoPlayback.base.width).toBe(640);
    expect(geoPlayback.base.height).toBe(900);

    // Tile map playback: compileTileMap, compileTileMapAtPlayhead, compileTileMapPlayback.
    const tileAtPlayhead = compileTileMap(timedTileSpec({ width: 640, height: 900 }), OPTS);
    expect(tileAtPlayhead.width).toBe(640);
    expect(tileAtPlayhead.height).toBe(900);

    const tileDirectPlayhead = compileTileMapAtPlayhead(
      timedTileSpec({ width: 640, height: 900 }),
      OPTS,
    );
    expect(tileDirectPlayhead.width).toBe(640);
    expect(tileDirectPlayhead.height).toBe(900);

    const tilePlayback = compileTileMapPlayback(timedTileSpec({ width: 640, height: 900 }), OPTS);
    expect(tilePlayback.base.width).toBe(640);
    expect(tilePlayback.base.height).toBe(900);
  });
});

describe('Test 7: specs without width/height compile byte-identical to baseline', () => {
  it('geo map without width/height matches base commit output byte-for-byte', () => {
    const json = serializeLayout(compileGeoMap(baseGeoMapSpec(), OPTS));
    expect(json).toMatchSnapshot();
  });

  it('quantitative tile map without width/height matches base commit output byte-for-byte', () => {
    const json = serializeLayout(compileTileMap(baseTileMapSpec(), OPTS));
    expect(json).toMatchSnapshot();
  });

  it('categorical tile map without width/height matches base commit output byte-for-byte', () => {
    const spec: TileMapSpec = {
      type: 'tilemap',
      data: { CA: 'high', TX: 'low', NY: 'medium', FL: 'high' },
      chrome: { title: 'Categorical Tile Map', source: 'Test source' },
    };
    const json = serializeLayout(compileTileMap(spec, OPTS));
    expect(json).toMatchSnapshot();
  });
});

import type { DesignDiagnostic, GeoMapLayout, Rect } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { compileGeoMap } from '../compile-geo-map';

// #202's repro: a 4x2 grid of districts that fills the drawing, one sized point each.
const names: string[] = [];
const features: GeoJSON.Feature[] = [];
for (let row = 0; row < 2; row++)
  for (let column = 0; column < 4; column++) {
    const name = `District ${names.length + 1}`;
    const x = -109 + column * 1.75;
    const y = 37 + row * 2;
    names.push(name);
    features.push({
      type: 'Feature',
      id: name,
      properties: { name },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [x, y],
            [x + 1.75, y],
            [x + 1.75, y + 2],
            [x, y + 2],
            [x, y],
          ],
        ],
      },
    });
  }

type Extra = Record<string, unknown>;

function districtMap(extra: Extra = {}, points: Extra = {}) {
  return {
    type: 'map',
    data: [],
    geo: { features: { type: 'FeatureCollection', features }, projection: 'mercator' },
    encoding: {},
    points: {
      data: names.map((name, i) => ({ name, value: i + 1 })),
      feature: { field: 'name', type: 'nominal' },
      size: { field: 'value', type: 'quantitative' },
      ...points,
    },
    ...extra,
  };
}

/** The repro plus a choropleth, so the side column must also hold the color key. */
const choropleth = {
  data: names.map((name, i) => ({ name, rate: i * 10 })),
  encoding: {
    key: { field: 'name', type: 'nominal' },
    color: { field: 'rate', type: 'quantitative' },
  },
};

function compile(spec: unknown, width: number, height = Math.round(width * 0.6)) {
  const diagnostics: DesignDiagnostic[] = [];
  const warnings: string[] = [];
  const layout = compileGeoMap(spec, {
    width,
    height,
    onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    onWarn: (message) => warnings.push(message),
  });
  return { layout, diagnostics, warnings };
}

function overlap(a: Rect, b: Rect): number {
  return (
    Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
  );
}

/** Square pixels the size key shares with the regions, in screen space (the issue's measure). */
function keyOverFeatures(layout: GeoMapLayout): number {
  const key = layout.pointSizeLegend!.bounds;
  return layout.features.reduce(
    (sum, { bounds }) =>
      sum + overlap(key, { ...bounds, x: bounds.x + layout.area.x, y: bounds.y + layout.area.y }),
    0,
  );
}

describe('size key falls back to a side column when every corner is covered (#202)', () => {
  it('reserves a column beside the map at 320 px so the key covers no region', () => {
    const { layout, diagnostics } = compile(districtMap(), 320);
    expect(layout.pointSizeLegend).not.toBeNull();
    expect(keyOverFeatures(layout)).toBe(0);
    expect(layout.pointSizeLegend!.bounds.x).toBeGreaterThanOrEqual(
      layout.area.x + layout.area.width,
    );
    expect(diagnostics.map((d) => d.code)).not.toContain('MAP_SIDE_LEGEND_FALLBACK');
  });

  it('matches the layout an authored bottom-right legend gets', () => {
    const fallback = compile(districtMap(), 320).layout;
    const authored = compile(districtMap({ legend: { position: 'bottom-right' } }), 320).layout;
    expect(fallback.area).toEqual(authored.area);
    expect(fallback.pointSizeLegend!.bounds).toEqual(authored.pointSizeLegend!.bounds);
  });

  it('keeps the overlay at 480 px, where a corner is clear', () => {
    const { layout } = compile(districtMap(), 480);
    // Bounds captured before the fallback existed.
    expect(layout.area).toEqual({ x: 20, y: 20, width: 440, height: 200.4 });
    expect(layout.pointSizeLegend!.bounds).toEqual({ x: 387, y: 125.4, width: 55, height: 77 });
    expect(keyOverFeatures(layout)).toBe(0);
  });

  it('keeps the overlay when the side column does not fit a narrow choropleth', () => {
    // At 200x192 every corner is covered, and the column cannot also seat the color key.
    const run = () => compile(districtMap(choropleth), 200, 192);
    expect(run).not.toThrow();
    const { layout, diagnostics } = run();
    // The first pass's overlay stands, with the bounds it had before the fallback existed.
    expect(layout.area).toEqual({ x: 10, y: 67, width: 180, height: 115 });
    expect(layout.pointSizeLegend!.bounds).toEqual({ x: 28, y: 87, width: 55, height: 77 });
    expect(keyOverFeatures(layout)).toBeGreaterThan(0);
    expect(diagnostics.map((d) => d.code)).not.toContain('MAP_SIDE_LEGEND_FALLBACK');
  });

  it('leaves an authored legend position alone even when its key covers regions', () => {
    const { layout } = compile(districtMap({ legend: { position: 'top-left' } }), 320);
    const key = layout.pointSizeLegend!.bounds;
    expect(overlap(key, layout.area)).toBe(key.width * key.height);
    expect(keyOverFeatures(layout)).toBeGreaterThan(0);
  });

  it('draws no key and reserves no column when the size key is hidden', () => {
    const hidden = compile(
      districtMap({}, { size: { field: 'value', type: 'quantitative', legend: null } }),
      320,
    );
    const bare = compile(districtMap({ legend: { show: false } }), 320);
    expect(hidden.layout.pointSizeLegend).toBeNull();
    expect(bare.layout.pointSizeLegend).toBeNull();
    // No side column: the map keeps the full width the overlay pass gave it.
    expect(hidden.layout.area.width).toBe(300);
  });

  it('reports each spec warning and diagnostic once when the fallback wins', () => {
    const spec = districtMap({ theme: { locale: 'xx-NOPE' } });
    const { layout, warnings, diagnostics } = compile(spec, 320);
    expect(layout.pointSizeLegend!.bounds.x).toBeGreaterThanOrEqual(
      layout.area.x + layout.area.width,
    );
    expect(warnings.length).toBeGreaterThan(0);
    expect(new Set(warnings).size).toBe(warnings.length);
    const codes = diagnostics.map((d) => d.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('reports each spec warning once when the overlay wins', () => {
    const spec = districtMap({ ...choropleth, theme: { locale: 'xx-NOPE' } });
    const { warnings, diagnostics } = compile(spec, 200, 192);
    expect(warnings.length).toBeGreaterThan(0);
    expect(new Set(warnings).size).toBe(warnings.length);
    const codes = diagnostics.map((d) => d.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe('a static playhead decides the size key fallback like the live playback (#202)', () => {
  // Small regions at the middle of each edge leave the four corners clear. Year 1 shows
  // one point in the middle; year 2 adds a point in every corner, so only the live base,
  // which holds every point that ever shows, sees all four corners covered.
  const square = (x: number, y: number, id: string): GeoJSON.Feature => ({
    type: 'Feature',
    id,
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x - 0.1, y - 0.1],
          [x + 0.1, y - 0.1],
          [x + 0.1, y + 0.1],
          [x - 0.1, y + 0.1],
          [x - 0.1, y - 0.1],
        ],
      ],
    },
  });
  const corners = [
    [-1.45, 0.95],
    [1.45, 0.95],
    [-1.45, -0.95],
    [1.45, -0.95],
  ];
  const timed = {
    type: 'map',
    data: [],
    geo: {
      features: {
        type: 'FeatureCollection',
        features: [
          square(0, 1, 'n'),
          square(0, -1, 's'),
          square(-1.5, 0, 'w'),
          square(1.5, 0, 'e'),
        ],
      },
      projection: 'mercator',
    },
    encoding: {},
    points: {
      data: [
        { id: 'c', lon: 0, lat: 0, value: 10, year: 2001 },
        { id: 'c', lon: 0, lat: 0, value: 10, year: 2002 },
        ...corners.map(([lon, lat], i) => ({ id: `k${i}`, lon, lat, value: 40, year: 2002 })),
      ],
      longitude: { field: 'lon', type: 'quantitative' },
      latitude: { field: 'lat', type: 'quantitative' },
      size: { field: 'value', type: 'quantitative' },
      key: { field: 'id', type: 'nominal' },
      time: { field: 'year', type: 'ordinal' },
    },
  };

  it('lays out the first period with the base frame the live playback uses', () => {
    const options = { width: 400, height: 260 };
    const base = compileGeoMapPlayback(timed, options).base;
    const first = compileGeoMap(timed, { ...options, playbackT: 0 });
    // The base takes the side column; the first period must too.
    expect(base.pointSizeLegend!.bounds.x).toBeGreaterThanOrEqual(base.area.x + base.area.width);
    expect(first.area).toEqual(base.area);
    expect(first.pointSizeLegend?.bounds).toEqual(base.pointSizeLegend?.bounds);
  });
});

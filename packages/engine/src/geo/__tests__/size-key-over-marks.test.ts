import type { DesignDiagnostic, GeoMapLayout, Rect } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../compile-geo-map';
import { markCoverage, occupiedBoundsSizeKeyCandidate } from '../layout';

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

const districtMap = (extra: Record<string, unknown> = {}) => ({
  type: 'map',
  data: [],
  geo: { features: { type: 'FeatureCollection', features }, projection: 'mercator' },
  encoding: {},
  points: {
    data: names.map((name, i) => ({ name, value: i + 1 })),
    feature: { field: 'name', type: 'nominal' },
    size: { field: 'value', type: 'quantitative' },
  },
  ...extra,
});

const compile = (spec: unknown, width: number) =>
  compileGeoMap(spec, { width, height: Math.round(width * 0.6) }) as GeoMapLayout;

describe('a size key with no clear corner keeps the map full size (#202)', () => {
  it('stays overlaid at 320 px, flagged as sitting over marks', () => {
    const layout = compile(districtMap(), 320);
    const key = layout.pointSizeLegend!;
    expect(key.overMarks).toBe(true);
    // No side column: the map keeps the whole width.
    expect(layout.area).toEqual({ x: 10, y: 10, width: 300, height: 172 });
    expect(key.bounds.x).toBeLessThan(layout.area.x + layout.area.width);
  });

  it('leaves the key unflagged where a corner is clear, at the bounds it had before', () => {
    const layout = compile(districtMap(), 480);
    expect(layout.pointSizeLegend!.overMarks).toBeUndefined();
    expect(layout.pointSizeLegend!.bounds).toEqual({ x: 387, y: 125.4, width: 55, height: 77 });
  });

  it('leaves an authored side column unflagged', () => {
    const layout = compile(districtMap({ legend: { position: 'bottom-right' } }), 320);
    expect(layout.pointSizeLegend!.overMarks).toBeUndefined();
  });

  it('keeps the point size key over marks when the stacked size keys cannot fit', () => {
    const lines = {
      feature: { field: 'from', type: 'nominal' },
      feature2: { field: 'to', type: 'nominal' },
      data: [
        { from: names[0], to: names[7], value: 10 },
        { from: names[4], to: names[3], value: 50 },
      ],
    };
    const options = { width: 320, height: 192 };
    // This key fits over the map but is too wide for the compact side gutter.
    const base = districtMap({ lines });
    const spec = {
      ...base,
      points: {
        ...base.points,
        size: { ...base.points.size, title: 'Annual district passenger totals' },
      },
    };
    const withoutLineSize = compileGeoMap(spec, options);
    const diagnostics: DesignDiagnostic[] = [];
    const layout = compileGeoMap(
      { ...spec, lines: { ...lines, size: { field: 'value', type: 'quantitative' } } },
      { ...options, onDiagnostic: (diagnostic) => diagnostics.push(diagnostic) },
    );
    expect(withoutLineSize.pointSizeLegend?.overMarks).toBe(true);
    expect(layout.pointSizeLegend).toEqual(withoutLineSize.pointSizeLegend);
    expect(layout.area).toEqual(withoutLineSize.area);
    expect(layout.lineSizeLegend).toBeNull();
    expect(diagnostics).toEqual([
      expect.objectContaining({ code: 'MAP_SIZE_LEGEND_UNFIT', path: '/lines/size' }),
    ]);
  });
});

describe('markCoverage samples real outlines, not bounding boxes', () => {
  // An L: the box spans 0..100 both ways, but the top-right quarter is empty.
  const ell = {
    bounds: { x: 0, y: 0, width: 100, height: 100 },
    path: 'M0,0L50,0L50,50L100,50L100,100L0,100Z',
  };
  const origin = { x: 0, y: 0 };

  it('finds a corner inside the bounding box but outside the shape clear', () => {
    expect(markCoverage({ x: 60, y: 5, width: 30, height: 30 }, [], [ell], origin)).toBe(0);
  });

  it('measures the share over the shape and over exact rects', () => {
    expect(markCoverage({ x: 5, y: 60, width: 30, height: 30 }, [], [ell], origin)).toBe(1);
    const half = markCoverage(
      { x: 60, y: 5, width: 30, height: 30 },
      [{ x: 60, y: 5, width: 15, height: 30 }],
      [],
      origin,
    );
    expect(half).toBe(0.5);
  });
});

describe('occupiedBoundsSizeKeyCandidate with a coverage test', () => {
  const area: Rect = { x: 0, y: 0, width: 200, height: 200 };
  // A small box clips only the bottom-right corner, so it scores best... until the
  // coverage test says the right-hand corners really draw over marks.
  const obstacles: Rect[] = [
    { x: 170, y: 170, width: 5, height: 5 },
    { x: 0, y: 140, width: 60, height: 60 },
    { x: 140, y: 0, width: 60, height: 60 },
    { x: 0, y: 0, width: 50, height: 50 },
  ];
  const coversRight = (rect: Rect) => rect.x > 100;

  it('keeps the best-scored corner without a coverage test', () => {
    expect(occupiedBoundsSizeKeyCandidate(area, 40, 40, obstacles, 18)).toMatchObject({
      x: 142,
      y: 142,
    });
  });

  it('gives way to the best-scored corner that covers nothing', () => {
    expect(
      occupiedBoundsSizeKeyCandidate(area, 40, 40, obstacles, 18, [], coversRight),
    ).toMatchObject({ x: 18, y: 18 });
  });

  it('keeps the best-scored corner when every corner covers marks', () => {
    expect(
      occupiedBoundsSizeKeyCandidate(area, 40, 40, obstacles, 18, [], () => true),
    ).toMatchObject({ x: 142, y: 142 });
  });
});

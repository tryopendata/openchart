/**
 * Where flow lines can be drawn: unplaced and unprojectable ends, removed inset regions,
 * clipped great circles, and fitting line ink and arrows inside the frame.
 */
import type { GeoMapLinesLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import { geoMercator } from 'd3-geo';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import { lineMarkBounds } from '../line-geometry';
import {
  alaska,
  cornerIslandMap as base,
  coordinateEnds,
  featureEnds,
  quantitativeField as field,
  inlineGeo,
  key,
  measure,
  options,
  layoutSweep as sizes,
  spec,
  coordinateFieldEnds as startEnd,
  stateGeo,
  warning,
} from './lines-compile.test-support';

it('reports unprojectable and unmatched ends without a point warning', () => {
  const layout = compileGeoMap(
    spec(
      {
        feature: featureEnds.feature,
        longitude2: coordinateEnds.longitude2,
        latitude2: coordinateEnds.latitude2,
        key,
        data: [
          { id: 'pr', from: '06', x2: -66.5, y2: 18.2 },
          { id: 'unknown', from: 'no such state', x2: -99, y2: 31 },
          { id: 'valid', from: '06', x2: -99, y2: 31 },
        ],
      },
      stateGeo,
    ),
    options,
  );
  expect(layout.lineMarks.map(({ key }) => key)).toEqual(['valid']);
  expect(layout.warnings.filter(({ code }) => code !== 'NULL_PROJECTION')).toEqual([
    warning(['pr', 'unknown']),
  ]);
});

it('names coordinates inside removed inset regions in the unplaced warning', () => {
  const lines = {
    ...coordinateEnds,
    key,
    curve: 'straight' as const,
    data: [
      { id: 'to Alaska', x: -120, y: 37, x2: -149.9, y2: 61.2 },
      { id: 'to Texas', x: -120, y: 37, x2: -99, y2: 31 },
    ],
  };
  const withInset = (removeFromMain: boolean) =>
    compileGeoMap(
      spec(lines, {
        ...stateGeo,
        insets: [{ ...alaska, featureIds: [...alaska.featureIds], removeFromMain }],
      }),
      options,
    );
  const removed = withInset(true);
  expect(removed.lineMarks.map(({ key }) => key)).toEqual(['to Texas']);
  expect(removed.warnings.find(({ code }) => code === 'UNPLACED_LINES')).toEqual(
    warning(['to Alaska']),
  );
  const retained = withInset(false);
  expect(retained.lineMarks.map(({ key }) => key)).toEqual(['to Alaska', 'to Texas']);
  expect(retained.warnings.filter(({ code }) => code === 'UNPLACED_LINES')).toEqual([]);
});

const arcSizes = [330, 360, 680].flatMap((width) =>
  [12, 14].map((axisTick) => ({ width, axisTick })),
);

it.each(
  arcSizes,
)('fits every sampled point of a Washington-to-Maine arc at $width px with $axisTick px ticks', ({
  width,
  axisTick,
}) => {
  const layout = compileGeoMap(
    {
      ...spec(
        {
          ...featureEnds,
          arrow: true,
          data: [{ from: '53', to: '23' }],
        },
        stateGeo,
      ),
      theme: { fonts: { sizes: { axisTick } } },
    },
    { width, height: 280 },
  );
  const [mark] = layout.lineMarks;
  const [x, y, cx, cy, dx, dy, x2, y2] = mark.centerline
    .split(/[MC\s]+/)
    .filter(Boolean)
    .map(Number);
  const samples = Array.from({ length: 51 }, (_, index) => {
    const t = index / 50;
    const s = 1 - t;
    return [
      s ** 3 * x + 3 * s ** 2 * t * cx + 3 * s * t ** 2 * dx + t ** 3 * x2,
      s ** 3 * y + 3 * s ** 2 * t * cy + 3 * s * t ** 2 * dy + t ** 3 * y2,
    ];
  });
  expect(
    samples.every(
      ([x, y]) => x >= 0 && y >= 0 && x <= layout.area.width && y <= layout.area.height,
    ),
  ).toBe(true);
});

it('aggregates invalid coordinate and size rows, reporting only the first five keys', () => {
  const row = { id: 'zero width', x: 5, y: 5, x2: 45, y2: 5, amount: 0 };
  const bad = [
    { id: 'missing', x: undefined },
    { id: 'null', y: null },
    { id: 'string', x2: '45' },
    { id: 'infinite', y2: Infinity },
    { id: 'NaN', x: NaN },
    { id: 'same ends', x2: 5, y2: 5 },
    { id: 'within half a pixel', x2: 5.001, y2: 5 },
    { id: 'null size', amount: null },
    { id: 'NaN size', amount: NaN },
    { id: 'negative size', amount: -1 },
    { id: 'string size', amount: '4' },
  ];
  const make = (data: GeoMapLinesLayer['data']) =>
    compileGeoMap(spec({ ...coordinateEnds, key, size: measure('amount'), data }), options);
  const zero = make([row, ...bad.map((overrides) => ({ ...row, ...overrides }))]);
  expect(zero.lineMarks.map(({ key, strokeWidth }) => [key, strokeWidth])).toEqual([
    ['zero width', 1],
  ]);
  expect(zero.warnings).toEqual([warning(bad.map(({ id }) => id))]);
  expect(make([]).lineMarks).toEqual([]);
  expect(make([]).warnings).toEqual([]);
});

it('drops an antipodal great circle with its key in the placement warning', () => {
  const layout = compileGeoMap(
    spec(
      {
        ...coordinateEnds,
        key,
        curve: 'great-circle',
        data: [{ id: 'antipodes', x: 0, y: 0, x2: 180, y2: 0 }],
      },
      { ...inlineGeo, projection: 'equalEarth' },
    ),
    options,
  );
  expect(layout.lineMarks).toEqual([]);
  expect(layout.warnings).toEqual([warning(['antipodes'])]);
});

describe('lines on an identity map with islands in two corners', () => {
  const options = { width: 450, height: 450 };
  it('keeps the fitted projection when the tapered origin and its outline already fit', () => {
    const lines: GeoMapLinesLayer = {
      ...startEnd,
      curve: 'straight',
      size: { ...field('trips'), scale: { range: [8, 8] }, legend: null },
      data: [{ x: 50, y: 0.4, x2: 85, y2: 14, trips: 10 }],
    };
    const layout = compileGeoMap({ ...base, lines }, options);
    const withoutLines = compileGeoMap({ ...base, lines: { ...lines, data: [] } }, options);
    expect(layout.features.map(({ bounds }) => bounds)).toEqual(
      withoutLines.features.map(({ bounds }) => bounds),
    );
    expect(layout.warnings).toEqual([]);
    expect(layout.lineMarks.map(({ key }) => key)).toEqual(['50,0.4|85,14']);
    expect(lineMarkBounds(layout.lineMarks[0]).y).toBeGreaterThanOrEqual(0);
  });

  it.each(
    sizes,
  )('refits when only the integrated head extends past the viewport at $width px with $axisTick px ticks', ({
    width,
    axisTick,
  }) => {
    const dimensions = { width, height: width };
    const map: GeoMapSpec = { ...base, theme: { fonts: { sizes: { axisTick } } } };
    const original = compileGeoMap({ ...map, lines: { ...startEnd, data: [] } }, dimensions);
    const { bounds } = original.features.find(({ id }) => id === 'bottom-left')!;
    const x = (6 - bounds.x) / (bounds.width / 10);
    const lines: GeoMapLinesLayer = {
      ...startEnd,
      curve: 'straight',
      size: { ...field('trips'), scale: { range: [8, 8] }, legend: null },
      data: [{ x, y: 20, x2: x, y2: 80, trips: 10 }],
    };
    const body = compileGeoMap({ ...map, lines }, dimensions);
    const arrow = compileGeoMap({ ...map, lines: { ...lines, arrow: true } }, dimensions);
    expect(body.features).toEqual(original.features);
    expect(arrow.warnings).toEqual([]);
    expect(arrow.lineMarks.map(({ key }) => key)).toEqual(body.lineMarks.map(({ key }) => key));
    const [mark] = arrow.lineMarks;
    expect(Math.min(...mark.head!.map((point) => point.x))).toBeGreaterThanOrEqual(1);
    expect(arrow.features.map((feature) => feature.bounds)).not.toEqual(
      original.features.map((feature) => feature.bounds),
    );
  });

  it('skips great-circle samples outside the Mercator stream clip', () => {
    const region = (id: string, x: number, y: number): GeoJSON.Feature => ({
      type: 'Feature',
      id,
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [x, y],
            [x, y - 1],
            [x + 0.001, y - 1],
            [x + 0.001, y],
            [x, y],
          ],
        ],
      },
    });
    const polarFeatures: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [region('south', -150, -70), region('north', 150, 80)],
    };
    const layout = compileGeoMap(
      {
        ...base,
        geo: { features: polarFeatures, projection: 'mercator' },
        lines: { ...startEnd, curve: 'great-circle', data: [{ x: -87, y: 80, x2: 87, y2: 80 }] },
      },
      options,
    );
    const [mark] = layout.lineMarks;
    const paths = mark.centerline.split('M ').filter(Boolean);
    expect(paths.map((path) => path.includes(' L '))).toEqual([true, true]);
    const points = paths.flatMap((path) =>
      path
        .split(/[L\s]+/)
        .filter(Boolean)
        .map(Number),
    );
    const ys = points.filter((_, index) => index % 2);
    // Recover the Mercator scale and vertical offset from the two unchanged latitudes.
    const unit = geoMercator().scale(1).translate([0, 0]);
    const north = layout.features.find(({ id }) => id === 'north')!.bounds.y;
    const south = layout.features.find(({ id }) => id === 'south')!.bounds.y;
    const sy = unit([0, -70])![1];
    const ny = unit([0, 80])![1];
    const scale = (south - north) / (sy - ny);
    const northClip = north + scale * (-Math.PI - ny);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(northClip - 0.01);
  });

  it('warns about an end inside a polygon nested in a removed planar inset', () => {
    const topology = {
      type: 'Topology',
      objects: {
        regions: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'Polygon', id: 'main', arcs: [[0]] },
            {
              type: 'GeometryCollection',
              id: 'remote',
              geometries: [{ type: 'Polygon', arcs: [[1]] }],
            },
          ],
        },
      },
      arcs: [
        [
          [0, 0],
          [100, 0],
          [100, 100],
          [0, 100],
          [0, 0],
        ],
        [
          [120, 30],
          [140, 30],
          [140, 50],
          [120, 50],
          [120, 30],
        ],
      ],
    };
    const layout = compileGeoMap(
      {
        ...base,
        geo: {
          features: topology,
          objectKey: 'regions',
          projection: 'identity',
          insets: [
            {
              id: 'remote',
              label: 'Remote',
              featureIds: ['remote'],
              placement: 'bottom-right',
              width: 100,
            },
          ],
        },
        lines: {
          ...startEnd,
          data: [
            { x: 40, y: 40, x2: 130, y2: 40 },
            { x: 40, y: 40, x2: 70, y2: 40 },
          ],
        },
      },
      options,
    );
    expect(layout.lineMarks.map(({ key }) => key)).toEqual(['40,40|70,40']);
    expect(layout.warnings.map(({ code, context }) => [code, context])).toEqual([
      ['MAP_LINES_VIEWS', undefined],
      ['UNPLACED_LINES', { count: 1, keys: ['40,40|130,40'] }],
    ]);
  });

  it('reports a line whose stroke cannot fit a positive drawing area', () => {
    const layout = compileGeoMap(
      {
        ...base,
        watermark: false,
        lines: {
          ...startEnd,
          curve: 'straight',
          size: { ...field('w'), scale: { range: [1, 12] } },
          data: [
            { x: 5, y: 50, x2: 95, y2: 50, w: 100 },
            { x: 5, y: 50, x2: 95, y2: 50, w: 0 },
          ],
        },
      },
      { width: 450, height: 50 },
    );
    expect(layout.area.height).toBe(10);
    expect(
      layout.lineMarks.map(({ key, strokeWidth, animationIndex }) => [
        key,
        strokeWidth,
        animationIndex,
      ]),
    ).toEqual([['5,50|95,50#2', 1, 0]]);
    expect(layout.warnings.map(({ code, context }) => [code, context])).toEqual([
      ['UNPLACED_LINES', { count: 1, keys: ['5,50|95,50'] }],
    ]);
  });

  it('fits coordinate lines that extend beyond the basemap, including the arrow and stroke', () => {
    const layout = compileGeoMap(
      {
        ...base,
        lines: {
          ...startEnd,
          curve: 'straight',
          arrow: true,
          size: field('trips'),
          data: [{ x: 40, y: 50, x2: 180, y2: 50, trips: 100 }],
        },
      },
      { width: options.width, height: 260 },
    );
    const [line] = layout.lineMarks;
    // The integrated tip stops 2.5 px short of the destination anchor.
    expect(line.head?.[1]).toEqual({
      x: expect.closeTo(line.x2 - 2.5, 2),
      y: expect.closeTo(line.y2, 2),
    });
    const { x, y, width, height } = lineMarkBounds(line);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(layout.area.width);
    expect(y + height).toBeLessThanOrEqual(layout.area.height);
  });

  it('uses empty line collections if the frame is too small to draw', () => {
    const layout = compileGeoMap(
      {
        ...base,
        lines: { ...startEnd, data: [{ x: 20, y: 30, x2: 70, y2: 60 }] },
      },
      { width: 1, height: 1 },
    );
    expect({
      marks: layout.lineMarks,
      table: layout.a11y.dataTableFallback,
      tooltips: [...layout.tooltipDescriptors],
    }).toEqual({ marks: [], table: [], tooltips: [] });
  });
});

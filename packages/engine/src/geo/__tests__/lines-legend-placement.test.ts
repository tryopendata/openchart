/**
 * Where the flow line width key goes: its preferred corner, the gutter when line ink or
 * islands fill every corner, and steady placement across the sweep and playback.
 */
import type { DesignDiagnostic, GeoMapLinesLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import {
  cornerIslandMap as base,
  quantitativeField as field,
  layoutSweep as sizes,
  coordinateFieldEnds as startEnd,
} from './lines-compile.test-support';
import {
  bottom,
  inlineMap,
  lineRows,
  lines,
  nominal,
  overlaps,
  overlaySweep,
  points,
  quantitative,
  right,
  square,
  stateMap,
  viewport,
} from './lines-legend.test-support';

type ColorKeyPosition = 'bottom' | 'top' | 'right' | 'top-left';
const colorKeySweep = (position: ColorKeyPosition) =>
  [330, 360, 680].flatMap((width) => [12, 14].map((font) => ({ width, font, position })));
/** Both color keys at one position, with the line key stacked below the point key inside the chrome. */
function stackedColorKeys({
  width,
  font,
  position,
}: {
  width: number;
  font: number;
  position: ColorKeyPosition;
}) {
  const spec: GeoMapSpec = {
    ...stateMap,
    legend: { position },
    chrome: { title: 'US routes', source: 'Route records' },
    theme: { fonts: { sizes: { axisTick: font, small: font } } },
    points,
    lines: { ...lines, size: undefined },
  };
  const opts = { ...viewport, width };
  const layout = compileGeoMap(spec, opts);
  const point = layout.pointCategoricalLegend!;
  const line = layout.lineCategoricalLegend!;
  expect([point.position, line.position]).toEqual([position, position]);
  expect(line.bounds.y).toBeGreaterThanOrEqual(bottom(point.bounds));
  expect(line.bounds.y).toBeGreaterThanOrEqual(layout.chrome.topHeight);
  expect(bottom(line.bounds)).toBeLessThanOrEqual(layout.height - layout.chrome.bottomHeight);
  return { spec, opts, layout, point, line };
}

it.each(
  colorKeySweep('bottom'),
)('places point and line color keys at $position ($width px, $font px)', (row) => {
  const { spec, opts, layout, point, line } = stackedColorKeys(row);
  expect(overlaps(point.bounds, layout.area)).toBe(false);
  expect(overlaps(line.bounds, layout.area)).toBe(false);
  // The line key adds its own row, 8px below the point key, to the reserved band.
  const withoutLines = compileGeoMap({ ...spec, lines: undefined }, opts);
  expect(withoutLines.area.height - layout.area.height).toBe(line.bounds.height + 8);
  expect(line.bounds.y - bottom(point.bounds)).toBe(8);
});

it.each(
  colorKeySweep('top'),
)('places point and line color keys at $position ($width px, $font px)', (row) => {
  const { layout, point, line } = stackedColorKeys(row);
  expect(overlaps(point.bounds, layout.area)).toBe(false);
  expect(overlaps(line.bounds, layout.area)).toBe(false);
});

it.each(
  colorKeySweep('right'),
)('places point and line color keys at $position ($width px, $font px)', (row) => {
  const { layout, point, line } = stackedColorKeys(row);
  expect(point.bounds.x).toBeGreaterThan(right(layout.area));
  expect(line.bounds.x).toBe(point.bounds.x);
});

it.each(
  colorKeySweep('top-left'),
)('places point and line color keys at $position ($width px, $font px)', (row) => {
  const { layout, line } = stackedColorKeys(row);
  expect(line.bounds.x).toBeGreaterThan(layout.area.x);
  expect(bottom(line.bounds)).toBeLessThanOrEqual(bottom(layout.area));
});

it('moves the width key to the gutter when small islands occupy all four corners', () => {
  const { lines: routes, ...map } = inlineMap(10);
  const features = [
    square('06', 32, 10, 10, 32),
    square('48', 58, 10, 10, 32),
    square('extent-top', 0, 0.1, 0.1),
    square('extent-bottom', 99.9, 0.1, 0.1, 74.9),
    ...[5, 95].flatMap((x) => [7, 68].map((y) => square(`island-${x}-${y}`, x, 0.1, 0.1, y))),
  ];
  const layout = compileGeoMap(
    {
      ...map,
      lines: routes,
      geo: { projection: 'identity', features: { type: 'FeatureCollection', features } },
    },
    viewport,
  );
  expect(layout.lineSizeLegend?.position).toBe('right');
  expect(layout.lineSizeLegend!.bounds.x).toBeGreaterThan(right(layout.area));
});

it('fits the size gutter beside a floating ramp on a short, wide focused map', () => {
  const spec = inlineMap(48);
  const layout = compileGeoMap(
    {
      ...spec,
      geo: { ...spec.geo, focus: '06' },
      points: {
        ...points,
        data: points.data.slice(0, 2),
        color: undefined,
        size: quantitative('rate'),
      },
      legend: { position: 'top-left' },
      lines: { ...spec.lines, color: { ...quantitative('rate'), scale: { type: 'linear' } } },
    },
    { width: 680, height: 260 },
  );
  const line = layout.lineSizeLegend!;
  const point = layout.pointSizeLegend!;
  const ramp = layout.lineContinuousLegend!;
  expect([line.position, point.position, ramp.position]).toEqual(['right', 'right', 'top-left']);
  expect(line.bounds.x).toBeGreaterThan(right(layout.area));
  expect(right(ramp.bounds)).toBeLessThan(right(layout.area));
  expect(bottom(point.bounds)).toBeLessThanOrEqual(bottom(layout.area));
});

it('keeps a floating categorical key inside the map after reserving a size gutter', () => {
  const spec = inlineMap(10);
  const layout = compileGeoMap(
    {
      ...spec,
      geo: { ...spec.geo, focus: '06' },
      lines: { ...spec.lines, color: lines.color },
      legend: { position: 'top-left' },
    },
    viewport,
  );
  expect(layout.lineSizeLegend?.position).toBe('right');
  expect(right(layout.lineCategoricalLegend!.bounds) + 10).toBeLessThanOrEqual(right(layout.area));
});

it('leaves the inset shelf clear when the floating key is taller than the root viewport', () => {
  const diagnostics: DesignDiagnostic[] = [];
  const layout = compileGeoMap(
    {
      ...stateMap,
      geo: {
        ...stateMap.geo,
        insets: [
          {
            id: 'alaska',
            label: 'Alaska',
            featureIds: ['02'],
            placement: 'bottom-left',
            width: 120,
          },
        ],
      },
      legend: { position: 'top-left' },
      lines: {
        ...lines,
        size: undefined,
        data: Array.from({ length: 9 }, (_, index) => ({
          ...lineRows[index % lineRows.length],
          kind: `Route ${index + 1} – ${'regional connections '.repeat(4)}`,
        })),
      },
    },
    { width: 360, height: 310, onDiagnostic: (diagnostic) => diagnostics.push(diagnostic) },
  );
  expect(layout.views?.map(({ viewId }) => viewId)).toEqual(['root', 'alaska']);
  expect(layout.lineCategoricalLegend).toBeNull();
  expect(diagnostics.filter(({ path }) => path === '/lines/color')).toEqual([
    expect.objectContaining({ code: 'MAP_SIZE_LEGEND_UNFIT', path: '/lines/color' }),
  ]);
});

const diagonalRoute: GeoMapLinesLayer = {
  ...lines,
  curve: 'arc',
  color: undefined,
  data: [
    { from: '53', to: '12', volume: 100 },
    // The scale needs two values. The second row has no drawable route.
    { from: '53', to: '53', volume: 0 },
  ],
};

/** The diagonal route with and without its width key, at one sweep width and text size. */
function diagonalKey({ width, axisTick }: { width: number; axisTick: number }) {
  const spec = {
    ...stateMap,
    lines: diagonalRoute,
    theme: { fonts: { sizes: { axisTick, small: axisTick } } },
  };
  const options = { width, height: 420 };
  const layout = compileGeoMap(spec, options);
  const withoutKey = compileGeoMap(
    { ...spec, lines: { ...diagonalRoute, size: { ...diagonalRoute.size, legend: null } } },
    options,
  );
  expect(layout.lineMarks.map(({ data }) => data)).toEqual([diagonalRoute.data[0]]);
  return { layout, withoutKey };
}

// At 360px the 14px key is too tall for the only clear corner, so it alone moves to the gutter.
const gutterRow = { width: 360, axisTick: 14 };
it.each(
  overlaySweep.filter(({ width, axisTick }) => width !== 360 || axisTick !== 14),
)('places the Washington–Florida width key at $width px with $axisTick px text', (row) => {
  const { layout, withoutKey } = diagonalKey(row);
  expect(layout.area).toEqual(withoutKey.area);
  expect(layout.lineSizeLegend?.position).toBe('bottom-right');
});

it.each([
  gutterRow,
])('places the Washington–Florida width key at $width px with $axisTick px text', (row) => {
  // The taller key reaches Maine in the only corner clear at 12px.
  const { layout, withoutKey } = diagonalKey(row);
  const key = layout.lineSizeLegend!;
  expect(key.position).toBe('right');
  expect(key.bounds.x).toBe(right(layout.area) + 16);
  expect(right(key.bounds)).toBe(right(withoutKey.area));
});

it('keeps the width key and area steady as points play back over the diagonal arc', () => {
  const spec: GeoMapSpec = {
    ...stateMap,
    lines: diagonalRoute,
    points: {
      feature: nominal('state'),
      key: nominal('state'),
      time: quantitative('year'),
      data: [
        { state: '53', year: 2020 },
        { state: '12', year: 2021 },
      ],
    },
  };
  const options = { width: 360, height: 420 };
  const withoutKey = compileGeoMap(
    { ...spec, lines: { ...diagonalRoute, size: { ...diagonalRoute.size, legend: null } } },
    options,
  );
  const early = compileGeoMap(spec, { ...options, playbackT: 0 });
  const late = compileGeoMap(spec, { ...options, playbackT: 1 });
  expect([early.pointMarks.map(({ key }) => key), late.pointMarks.map(({ key }) => key)]).toEqual([
    ['53'],
    ['12'],
  ]);
  expect([early.area, late.area]).toEqual([withoutKey.area, withoutKey.area]);
  expect(early.lineSizeLegend?.position).toBe('bottom-right');
  expect(late.lineSizeLegend).toEqual(early.lineSizeLegend);
});

const cornerRoutes: GeoMapSpec = {
  ...inlineMap(10),
  geo: {
    projection: 'identity',
    features: {
      type: 'FeatureCollection',
      features: [
        square('left-top', 0, 0.1, 0.1, 4),
        square('right-top', 99.9, 0.1, 0.1, 4),
        square('left-bottom', 0, 0.1, 0.1, 49),
        square('right-bottom', 99.9, 0.1, 0.1, 49),
        square('extent-top', 50, 0.1, 0.1),
        square('extent-bottom', 50, 0.1, 0.1, 52.9),
      ],
    },
  },
  lines: {
    ...lines,
    color: undefined,
    curve: 'straight',
    data: [
      { from: 'left-top', to: 'right-top', volume: 10 },
      { from: 'left-bottom', to: 'right-bottom', volume: 100 },
    ],
  },
};

it('moves the width key to a gutter when line ink crosses every corner', () => {
  const spec = cornerRoutes;
  const options = { width: 680, height: 420 };
  const layout = compileGeoMap(spec, options);
  const withoutRoutes = compileGeoMap(
    {
      ...spec,
      lines: {
        ...spec.lines,
        data: [
          { from: 'left-top', to: 'left-top', volume: 10 },
          { from: 'left-bottom', to: 'left-bottom', volume: 100 },
        ],
      },
    },
    options,
  );
  expect(withoutRoutes.lineSizeLegend?.position).toBe('bottom-right');
  expect(layout.lineSizeLegend?.position).toBe('right');
  expect(layout.lineSizeLegend?.bounds.x).toBe(right(layout.area) + 16);
  expect(right(layout.lineSizeLegend!.bounds)).toBe(right(withoutRoutes.area));
});

it('reserves the same gutter before and after a timed point fills the last open corner', () => {
  const spec: GeoMapSpec = {
    ...cornerRoutes,
    geo: {
      projection: 'identity',
      features: {
        type: 'FeatureCollection',
        features: [
          square('top', 50, 0.1, 0.1),
          square('bottom', 50, 0.1, 0.1, 52.9),
          square('left', 0, 0.1, 0.1, 26),
          square('right', 99.9, 0.1, 0.1, 26),
        ],
      },
    },
    lines: {
      ...cornerRoutes.lines,
      longitude: quantitative('x'),
      latitude: quantitative('y'),
      longitude2: quantitative('x2'),
      latitude2: quantitative('y2'),
      feature: undefined,
      feature2: undefined,
      data: [
        { x: 0.05, y: 4.05, x2: 99.95, y2: 4.05, volume: 10 },
        { x: 90, y: 49.05, x2: 99.95, y2: 49.05, volume: 100 },
      ],
    },
    points: {
      longitude: quantitative('x'),
      latitude: quantitative('y'),
      key: nominal('id'),
      time: quantitative('year'),
      data: [
        { id: 'station', x: 50, y: 26, year: 2020 },
        { id: 'station', x: 4, y: 47, year: 2021 },
      ],
    },
  };
  const options = { width: 680, height: 420 };
  const early = compileGeoMap(spec, { ...options, playbackT: 0 });
  const late = compileGeoMap(spec, { ...options, playbackT: 1 });
  expect(early.area).toEqual(late.area);
  expect(early.lineSizeLegend).toEqual(late.lineSizeLegend);
  expect(late.lineSizeLegend?.position).toBe('right');
  expect(late.lineSizeLegend?.bounds.x).toBe(right(late.area) + 16);
});

it('fits an overlong width title and a categorical label on a compact map', () => {
  const spec = inlineMap(10);
  const description = 'International long-haul and domestic feeder route interconnection '.repeat(
    5,
  );
  const layout = compileGeoMap(
    {
      ...spec,
      lines: {
        ...spec.lines,
        size: { ...lines.size, title: description },
        color: nominal('kind'),
        data: lineRows.map((row) => ({ ...row, from: '06', to: '48', kind: description })),
      },
    },
    { ...viewport, width: 330 },
  );
  expect(layout.lineSizeLegend?.title).toMatch(/^International .*…$/);
  const key = layout.lineCategoricalLegend!;
  expect(key.entries.map(({ label }) => label)).toEqual([
    expect.stringMatching(/^International .*…$/),
  ]);
  expect(key.entryPositions?.map(({ x, width }) => x + width <= right(key.bounds))).toEqual([true]);
});

it('contains wide formatted ramp tick labels within a compact overlay', () => {
  const layout = compileGeoMap(
    {
      ...inlineMap(10),
      legend: { position: 'top-left' },
      lines: {
        ...inlineMap(10).lines,
        size: undefined,
        color: {
          ...quantitative('rate'),
          format: `.1f ${'LONG TRIPS '.repeat(6)}`,
          scale: { type: 'linear' },
        },
      },
    },
    { ...viewport, width: 330 },
  );
  const key = layout.lineContinuousLegend!;
  expect(key.ticks.map(({ label }) => label)).toContainEqual(expect.stringContaining('…'));
  expect(right(key.bounds) + 10).toBeLessThanOrEqual(right(layout.area));
});

describe('lines on an identity map with islands in two corners', () => {
  it.each(
    sizes,
  )('moves the point size key when a line crosses its preferred corner at $width px with $axisTick px ticks', ({
    width,
    axisTick,
  }) => {
    const options = { width, height: width };
    const spec: GeoMapSpec = {
      ...base,
      theme: { fonts: { sizes: { axisTick } } },
      points: {
        data: [
          { x: 45, y: 45, trips: 10 },
          { x: 55, y: 55, trips: 20 },
        ],
        longitude: field('x'),
        latitude: field('y'),
        size: field('trips'),
      },
    };
    const layout = compileGeoMap(spec, options);
    const corner = layout.pointSizeLegend!.bounds;
    expect(corner.x).toBeGreaterThan(options.width / 2);
    expect(corner.y).toBeGreaterThan(options.height / 2);
    const left = Math.min(...layout.features.map(({ bounds }) => bounds.x));
    const top = Math.min(...layout.features.map(({ bounds }) => bounds.y));
    const right = Math.max(...layout.features.map(({ bounds }) => bounds.x + bounds.width));
    const pxPerUnit = (right - left) / 100;
    const x = (corner.x - 15 - layout.area.x - left) / pxPerUnit;
    const x2 = (corner.x + corner.width / 2 - layout.area.x - left) / pxPerUnit;
    const y = (corner.y + corner.height / 2 - layout.area.y - top) / pxPerUnit;
    const crossed = compileGeoMap(
      {
        ...spec,
        lines: { ...startEnd, curve: 'straight', data: [{ x, y, x2, y2: y }] },
      },
      options,
    );
    const [line] = crossed.lineMarks;
    const moved = crossed.pointSizeLegend!.bounds;
    const lineY = crossed.area.y + line.y1;
    expect(lineY).toBeGreaterThan(corner.y);
    expect(lineY).toBeLessThan(corner.y + corner.height);
    expect(crossed.area.x + line.x1).toBeLessThan(corner.x);
    expect(crossed.area.x + line.x2).toBeGreaterThan(corner.x);
    expect(moved.x).toBeLessThan(options.width / 2);
    expect(moved.y).toBeLessThan(options.height / 2);
    expect(crossed.pointSizeLegend?.overMarks).toBeUndefined();
  });

  it.each(
    sizes,
  )('steers the size key clear of a bundled fan at $width px with $axisTick px ticks', ({
    width,
    axisTick,
  }) => {
    const dimensions = { width, height: width };
    const map: GeoMapSpec = {
      ...base,
      theme: { fonts: { sizes: { axisTick } } },
      points: {
        data: [
          { x: 45, y: 45, trips: 10 },
          { x: 55, y: 55, trips: 20 },
        ],
        longitude: field('x'),
        latitude: field('y'),
        size: field('trips'),
      },
    };
    const plain = compileGeoMap(map, dimensions);
    const corner = plain.pointSizeLegend!.bounds;
    const left = Math.min(...plain.features.map(({ bounds }) => bounds.x)) + plain.area.x;
    const top = Math.min(...plain.features.map(({ bounds }) => bounds.y)) + plain.area.y;
    const scale =
      (Math.max(...plain.features.map(({ bounds }) => bounds.x + bounds.width)) +
        plain.area.x -
        left) /
      100;
    const x = (corner.x - 15 - left) / scale;
    const x2 = (corner.x + corner.width / 2 - left) / scale;
    const y = (corner.y + corner.height / 2 - top) / scale;
    const layout = compileGeoMap(
      {
        ...map,
        lines: {
          ...startEnd,
          bundle: true,
          data: [
            { x, y, x2, y2: y },
            { x, y, x2, y2: y + 2 },
          ],
        },
      },
      dimensions,
    );
    const [first, second] = layout.lineMarks;
    expect(first.centerline).toMatch(/^M .* C /);
    expect(second.centerline).toMatch(/^M .* C /);
    expect(
      Math.hypot(first.cubic![0].x - second.cubic![0].x, first.cubic![0].y - second.cubic![0].y),
    ).toBeCloseTo(0.75, 9);
    const moved = layout.pointSizeLegend!.bounds;
    expect(moved.y).toBeLessThan(width / 2);
    expect(layout.pointSizeLegend?.overMarks).toBeUndefined();
  });
});

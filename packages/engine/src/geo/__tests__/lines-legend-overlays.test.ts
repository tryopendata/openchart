/**
 * Floating point and line key overlays: stacking ramps, swatches and size keys, keeping
 * them clear of zoom controls, measuring them with host metrics, and reporting unfit keys.
 */
import type { DesignDiagnostic, GeoMapSpec } from '@opendata-ai/openchart-core';
import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { expect, it, vi } from 'vitest';
import { compileGeoMap } from '../../compile';
import { GEO_MAP_KIND } from '../compile-geo-map';
import { geoMapZoomControlsBounds } from '../layout';
import { lineMarkBounds } from '../line-geometry';
import { pointShapeBounds } from '../point-shapes';
import {
  allLineKeys,
  bottom,
  inlineMap,
  inSvg,
  lineRows,
  lines,
  nominal,
  overlaps,
  overlaySweep,
  points,
  quantitative,
  right,
  stateMap,
  viewport,
} from './lines-legend.test-support';

// Phones move both keys to the top band, 8px apart and 8px above the map; wider maps keep
// them in the bottom-right corner, 16px apart and flush with the map's bottom edge.
const rampKeys = [
  { width: 330, position: 'top', stackGap: 8, edgeGap: 8 },
  { width: 360, position: 'top', stackGap: 8, edgeGap: 8 },
  { width: 680, position: 'bottom-right', stackGap: 16, edgeGap: 0 },
  { width: 1100, position: 'bottom-right', stackGap: 16, edgeGap: 0 },
] as const;
it.each(
  rampKeys.flatMap((row) => [12, 14].map((font) => ({ ...row, font }))),
)('keeps a continuous ramp below the point key at $width px with $font px text', ({
  width,
  font,
  position,
  stackGap,
  edgeGap,
}) => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      legend: { position: 'bottom-right' },
      theme: { fonts: { sizes: { axisTick: font, small: font } } },
      points: {
        ...points,
        color: {
          ...nominal('kind'),
          title:
            width === 1100
              ? 'Population of selected places in the continental United States'
              : 'Stations',
        },
      },
      lines: {
        ...lines,
        size: undefined,
        color: {
          ...quantitative('rate'),
          title: 'Route rate',
          scale: { type: 'linear' },
        },
      },
    },
    { ...viewport, width },
  );
  const point = layout.pointCategoricalLegend!;
  const line = layout.lineContinuousLegend!;
  expect([point.position, line.position, line.mode]).toEqual([position, position, 'gradient']);
  expect([line.bounds.x, line.bounds.y]).toEqual([point.bounds.x, bottom(point.bounds) + stackGap]);
  const edge = {
    top: layout.area.y - bottom(line.bounds),
    'bottom-right': bottom(layout.area) - bottom(line.bounds),
  };
  expect(edge[position]).toBe(edgeGap);
  expect(right(line.bar)).toBe(right(line.bounds));
  expect(line.ticks).toHaveLength(4);
  for (const { x } of line.ticks) {
    expect(x).toBeGreaterThanOrEqual(line.bounds.x);
    expect(x).toBeLessThanOrEqual(right(line.bounds));
  }
});

it.each(
  [330, 360, 680].flatMap((width) =>
    [12, 14].flatMap((font) => [
      { placement: 'clear corner', height: 10, position: 'bottom-right' as const, width, font },
      {
        placement: 'covered corners',
        height: 28800 / (width - (width < 400 ? 60 : 80)),
        position: 'right' as const,
        width,
        font,
      },
    ]),
  ),
)('stacks the size keys at the $placement with $width px width and $font px text', ({
  height,
  position,
  width,
  font,
}) => {
  const layout = compileGeoMap(
    {
      ...inlineMap(height),
      theme: { fonts: { sizes: { axisTick: font, small: font } } },
      points: {
        ...points,
        data: points.data.slice(0, 2),
        color: undefined,
        size: quantitative('rate'),
      },
    },
    { ...viewport, width },
  );
  const line = layout.lineSizeLegend!;
  const point = layout.pointSizeLegend!;
  expect([line.position, point.position]).toEqual([position, position]);
  expect([point.bounds.x, point.bounds.y]).toEqual([line.bounds.x, bottom(line.bounds) + 16]);
  const union = {
    ...line.bounds,
    width: Math.max(line.bounds.width, point.bounds.width),
    height: bottom(point.bounds) - line.bounds.y,
  };
  const obstacles = [
    ...layout.features.map(({ bounds }) => bounds),
    ...layout.lineMarks.map((mark) => lineMarkBounds(mark)),
    ...layout.pointMarks.map(({ shape, height, r, cx, cy }) =>
      pointShapeBounds(shape, height ?? r, cx, cy),
    ),
  ];
  expect(obstacles.filter((box) => overlaps(union, inSvg(layout, box)))).toEqual([]);
  // A gutter key starts past the map's right edge; a corner key ends above its bottom edge.
  const clearance = {
    right: union.x - right(layout.area),
    'bottom-right': bottom(layout.area) - bottom(union),
  };
  expect(clearance[position]).toBeGreaterThan(0);
});

it('keeps the floating color panels clear of zoom controls', () => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      geo: { ...stateMap.geo, zoom: true },
      points,
      legend: { position: 'top-left' },
    },
    { width: 330, height: 450 },
  );
  const zoom = geoMapZoomControlsBounds(layout.area);
  const panels = [layout.pointCategoricalLegend!, layout.lineCategoricalLegend!].map(
    ({ bounds }) => ({
      x: bounds.x - 10,
      y: bounds.y - 8,
      width: bounds.width + 20,
      height: bounds.height + 16,
    }),
  );
  expect(panels.map((panel) => overlaps(panel, zoom))).toEqual([false, false]);
  expect(overlaps(panels[0], panels[1])).toBe(false);
});

it('reports an unsupported locale once when the size stack needs a second fit', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const layout = compileGeoMap(
      {
        ...inlineMap(48),
        locale: 'xy-ZZ',
        points: {
          ...points,
          data: points.data.slice(0, 2),
          color: undefined,
          size: quantitative('rate'),
        },
      },
      viewport,
    );
    expect(layout.lineSizeLegend?.position).toBe('right');
    expect(warn.mock.calls).toEqual([[expect.stringContaining('locale "xy-ZZ" is not supported')]]);
  } finally {
    warn.mockRestore();
  }
});

it('checks the authored document once when the size stack needs a second fit', () => {
  const check = GEO_MAP_KIND.check;
  const checked: unknown[] = [];
  GEO_MAP_KIND.check = (input) => {
    checked.push(input);
    return check(input);
  };
  try {
    const spec = {
      ...inlineMap(48),
      points: {
        ...points,
        data: points.data.slice(0, 2),
        color: undefined,
        size: quantitative('rate'),
      },
    };
    expect(compileGeoMap(spec, viewport).lineSizeLegend?.position).toBe('right');
    expect(checked).toEqual([spec]);
  } finally {
    GEO_MAP_KIND.check = check;
  }
});

it.each(
  overlaySweep,
)('keeps narrow point and line overlays at the same zoom inset at $width px with $axisTick px ticks', ({
  width,
  axisTick,
}) => {
  const spec: GeoMapSpec = {
    ...stateMap,
    geo: { ...stateMap.geo, zoom: true },
    points: { ...points, data: [{ state: '06', kind: 'A' }] },
    legend: { position: 'top-left' },
    theme: { fonts: { sizes: { axisTick, small: axisTick } } },
  };
  const options = { width, height: 420 };
  const withoutLines = compileGeoMap({ ...spec, lines: undefined }, options);
  const layout = compileGeoMap(
    {
      ...spec,
      lines: { ...lines, size: undefined, data: [{ ...lineRows[0], kind: 'B' }] },
    },
    options,
  );
  const point = layout.pointCategoricalLegend!;
  const line = layout.lineCategoricalLegend!;
  const zoom = geoMapZoomControlsBounds(layout.area);
  expect(point.bounds.y).toBe(withoutLines.pointCategoricalLegend?.bounds.y);
  expect(point.bounds.y).toBe(layout.area.y + 18);
  expect(line.bounds.y).toBe(bottom(point.bounds) + 16);
  expect(Math.max(right(point.bounds), right(line.bounds)) + 10).toBeLessThan(zoom.x);
});

it('measures the entire frozen point overlay when playback shows one category at a time', () => {
  const spec: GeoMapSpec = {
    ...stateMap,
    geo: { ...stateMap.geo, zoom: true },
    points: {
      ...points,
      key: nominal('state'),
      time: quantitative('year'),
      data: [
        { state: '06', kind: 'Hub', year: 2020 },
        { state: '36', kind: 'Long-distance arrivals by rail and by sea', year: 2021 },
      ],
    },
    legend: { position: 'top-left' },
    lines: undefined,
  };
  const options = { width: 315, height: 450 };
  const early = compileGeoMap(spec, { ...options, playbackT: 0 });
  const late = compileGeoMap(spec, { ...options, playbackT: 1 });
  expect(early.pointCategoricalLegend).toEqual(late.pointCategoricalLegend);
  expect(early.pointCategoricalLegend?.entries.map(({ label }) => label)).toEqual([
    'Hub',
    'Long-distance arrivals by rail and by sea',
  ]);
  expect(early.pointCategoricalLegend!.bounds.y - 8).toBe(
    bottom(geoMapZoomControlsBounds(early.area)),
  );
});

it('offsets a wide point overlay that reaches the zoom controls even without a line key', () => {
  const spec: GeoMapSpec = {
    ...stateMap,
    geo: { ...stateMap.geo, zoom: true },
    points: {
      ...points,
      data: [{ state: '06', kind: 'Long-distance arrivals by rail and by sea' }],
    },
    legend: { position: 'top-left' },
  };
  const options = { width: 315, height: 450 };
  const layout = compileGeoMap({ ...spec, lines: undefined }, options);
  const zoom = geoMapZoomControlsBounds(layout.area);
  const key = layout.pointCategoricalLegend!;
  expect(right(key.bounds) + 10).toBeGreaterThan(zoom.x);
  expect(key.bounds.y - 8).toBe(bottom(zoom));
});

it('clears the zoom controls when a ramp and shape key share a row', () => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      geo: { ...stateMap.geo, zoom: true },
      lines: undefined,
      legend: { position: 'top-left' },
      points: {
        ...points,
        data: [
          { state: '06', rate: 1, mode: 'A' },
          { state: '48', rate: 5, mode: 'B' },
        ],
        color: { ...quantitative('rate'), scale: { type: 'linear' } },
        shape: nominal('mode'),
      },
    },
    { width: 330, height: 450 },
  );
  const ramp = layout.pointContinuousLegend!;
  const shape = layout.pointCategoricalLegend!;
  const zoom = geoMapZoomControlsBounds(layout.area);
  expect(shape.bounds.x).toBeGreaterThan(right(ramp.bounds));
  expect(right(shape.bounds) + 10).toBeGreaterThan(zoom.x);
  expect(shape.bounds.y).toBe(ramp.bounds.y);
  expect(shape.bounds.y - 8).toBe(bottom(zoom));
});

it('keeps a narrow point key at the top when a wider line key is omitted', () => {
  const spec: GeoMapSpec = {
    ...stateMap,
    geo: { ...stateMap.geo, zoom: true },
    legend: { position: 'top-left' },
    points: { ...points, data: [{ state: '06', kind: 'Hub' }] },
    lines: undefined,
  };
  const diagnostics: DesignDiagnostic[] = [];
  const options = { width: 330, height: 260 };
  const baseline = compileGeoMap(spec, options);
  const layout = compileGeoMap(
    {
      ...spec,
      lines: {
        ...lines,
        size: undefined,
        data: Array.from({ length: 8 }, (_, index) => ({
          ...lineRows[index % lineRows.length],
          kind: `Route ${index} ${'by regional connection '.repeat(4)}`,
        })),
      },
    },
    { ...options, onDiagnostic: (diagnostic) => diagnostics.push(diagnostic) },
  );
  expect(layout.lineCategoricalLegend).toBeNull();
  expect(layout.pointCategoricalLegend).toEqual(baseline.pointCategoricalLegend);
  expect(diagnostics).toEqual([
    expect.objectContaining({ code: 'MAP_SIZE_LEGEND_UNFIT', path: '/lines/color' }),
  ]);
});

it('sizes a floating categorical point panel with the supplied font metrics', () => {
  const label = 'Airport shuttle';
  const layout = compileGeoMap(
    {
      ...stateMap,
      geo: { ...stateMap.geo, zoom: true },
      lines: undefined,
      points: { ...points, data: [{ state: '06', kind: label }] },
      legend: { position: 'top-left' },
    },
    {
      width: 330,
      height: 450,
      measureText: (text, size, weight) => ({
        width: text === label ? 250 : estimateTextWidth(text, size, weight),
        height: size,
      }),
    },
  );
  const key = layout.pointCategoricalLegend!;
  expect(key.bounds.width).toBe(key.swatchSize + key.swatchGap + 250);
  expect(key.bounds.y - 8).toBe(bottom(geoMapZoomControlsBounds(layout.area)));
});

it.each([
  ['a floating ramp with no width', 52, quantitative('rate')],
  ['floating categorical swatches without labels', 75, nominal('kind')],
] as const)('reports %s as unfit', (_, width, color) => {
  const diagnostics: DesignDiagnostic[] = [];
  const layout = compileGeoMap(
    { ...stateMap, legend: { position: 'top-left' }, lines: { ...lines, color, size: undefined } },
    { width, height: 420, onDiagnostic: (diagnostic) => diagnostics.push(diagnostic) },
  );
  expect(allLineKeys(layout)).toEqual([null, null, null]);
  expect(diagnostics.filter(({ path }) => path === '/lines/color')).toEqual([
    expect.objectContaining({ code: 'MAP_SIZE_LEGEND_UNFIT', path: '/lines/color' }),
  ]);
});

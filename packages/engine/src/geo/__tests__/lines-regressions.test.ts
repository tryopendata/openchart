import type { GeoMapLinesLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import { geoMercator } from 'd3-geo';
import { expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import { lineMarkBounds } from '../line-geometry';
import { resolveLineScales } from '../lines';
import { mapCompileErrors } from './fixtures/rejection';

const options = { width: 450, height: 450 };
const sizes = [330, 360, 680].flatMap((width) => [12, 14].map((axisTick) => ({ width, axisTick })));
const field = (name: string) => ({ type: 'quantitative' as const, field: name });
const startEnd = {
  longitude: field('x'),
  latitude: field('y'),
  longitude2: field('x2'),
  latitude2: field('y2'),
};

const features: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'top-right',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [90, 0],
            [100, 0],
            [100, 10],
            [90, 10],
            [90, 0],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'bottom-left',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 90],
            [10, 90],
            [10, 100],
            [0, 100],
            [0, 90],
          ],
        ],
      },
    },
  ],
};
const base: GeoMapSpec = {
  type: 'map',
  data: [],
  encoding: {},
  geo: { features, projection: 'identity' },
};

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

it('uses a visible theme color when the categorical palette is empty', () => {
  const lines = {
    ...startEnd,
    curve: 'straight' as const,
    data: [{ x: 20, y: 30, x2: 70, y2: 60, class: 'local' }],
  };
  for (const color of [undefined, { type: 'nominal' as const, field: 'class' }]) {
    const layer = { ...lines, color };
    const invalid = { colors: { categorical: [] } };
    expect(mapCompileErrors({ ...base, theme: invalid, lines: layer }, options)).toEqual([
      '/theme/colors/categorical: colors.categorical needs at least 1 item.',
    ]);
    const warnings: string[] = [];
    const layout = compileGeoMap(
      { ...base, lines: layer },
      {
        ...options,
        theme: invalid,
        onWarn: (message) => warnings.push(message),
      },
    );
    expect(warnings).toEqual([expect.stringContaining('/options/theme/colors/categorical')]);
    expect(layout.lineMarks.map(({ stroke }) => stroke)).toEqual([
      layout.theme.colors.categorical[0],
    ]);

    // The scale helper can still receive an empty palette from a custom resolved base.
    const theme = { ...layout.theme, colors: { ...layout.theme.colors, categorical: [] } };
    expect(resolveLineScales(layer, { theme }).color).toEqual(
      color
        ? {
            kind: 'categorical',
            channel: color,
            categories: ['local'],
            colors: new Map([['local', theme.colors.text]]),
          }
        : { kind: 'fixed', color: theme.colors.text },
    );
  }
});

it('gives an empty region encoding no key or description on a lines-only basemap', () => {
  const spec = { ...base, lines: { ...startEnd, data: [{ x: 20, y: 30, x2: 70, y2: 60 }] } };
  const plain = compileGeoMap(spec, options);
  const emptyColor = compileGeoMap(
    {
      ...spec,
      encoding: {
        key: { type: 'nominal', field: 'id' },
        color: { type: 'nominal', field: 'region' },
      },
    },
    options,
  );
  expect(emptyColor.area).toEqual(plain.area);
  expect(emptyColor.lineMarks).toEqual(plain.lineMarks);
  expect(emptyColor.a11y.altText).toBe('Map showing 2 regions with 1 flow line');
  expect(emptyColor.categoricalLegend).toBeNull();
  expect(emptyColor.warnings).toEqual([]);
});

it('makes the map keyboard navigable when a flow is its only drawable mark', () => {
  const topology = {
    type: 'Topology',
    objects: {
      regions: { type: 'Point', id: 'pr', coordinates: [-66.5, 18.2] },
      fit: {
        type: 'GeometryCollection',
        geometries: [
          { type: 'Point', coordinates: [-123, 48] },
          { type: 'Point', coordinates: [-85, 30] },
        ],
      },
    },
    arcs: [],
  };
  const layout = compileGeoMap(
    {
      ...base,
      geo: {
        features: topology,
        objectKey: 'regions',
        fitObjectKey: 'fit',
        projection: 'albersUsa',
      },
      lines: { ...startEnd, curve: 'straight', data: [{ x: -120, y: 40, x2: -100, y2: 36 }] },
    },
    options,
  );
  expect(layout.features).toEqual([]);
  expect(layout.lineMarks.map(({ key }) => key)).toEqual(['-120,40|-100,36']);
  expect(layout.a11y.keyboardNavigable).toBe(true);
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

it('falls back to start|end keys for missing, null and unstringifiable authored key cells', () => {
  const lines = {
    ...startEnd,
    key: { type: 'nominal' as const, field: 'id' },
    color: { type: 'nominal' as const, field: 'group' },
    tooltip: { type: 'nominal' as const, field: 'group' },
    data: [
      { id: null, x: 20, y: 30, x2: 70, y2: 60 },
      { x: 20, y: 30, x2: 70, y2: 60 },
      { id: { toString: null }, group: { toString: null }, x: 20, y: 30, x2: 70, y2: 60 },
    ],
  };
  const layout = compileGeoMap({ ...base, lines }, options);
  expect(layout.lineMarks.map(({ key, stroke }) => [key, stroke])).toEqual(
    ['20,30|70,60', '20,30|70,60#2', '20,30|70,60#3'].map((key) => [
      key,
      layout.theme.colors.categorical[0],
    ]),
  );
  expect([...layout.tooltipDescriptors.values()]).toEqual([
    { fields: [] },
    { fields: [] },
    { fields: [] },
  ]);
  expect(layout.warnings).toEqual([]);
});

it('assigns unique authored keys when a user key already contains a duplicate suffix', () => {
  const lines: GeoMapLinesLayer = {
    ...startEnd,
    key: { type: 'nominal', field: 'route' },
    curve: 'straight',
    data: ['route', 'route', 'route#2', 'route'].map((route) => ({
      route,
      x: 20,
      y: 30,
      x2: 70,
      y2: 60,
    })),
  };
  const layout = compileGeoMap({ ...base, lines }, options);
  expect(layout.lineMarks.map(({ key }) => key)).toEqual([
    'route',
    'route#2',
    'route#2#2',
    'route#3',
  ]);
  expect([...layout.tooltipDescriptors.keys()]).toEqual([
    'line:route',
    'line:route#2',
    'line:route#2#2',
    'line:route#3',
  ]);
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

it('carries static flow lines through map playback frames', () => {
  const spec: GeoMapSpec = {
    ...base,
    data: [
      { id: 'top-right', population: 4, year: 2020 },
      { id: 'top-right', population: 8, year: 2022 },
    ],
    encoding: {
      key: { type: 'nominal', field: 'id' },
      color: field('population'),
      time: { type: 'ordinal', field: 'year' },
    },
    lines: { ...startEnd, curve: 'straight', data: [{ x: 20, y: 30, x2: 70, y2: 60 }] },
  };
  const first = compileGeoMap(spec, { ...options, playbackT: 0 });
  const last = compileGeoMap(spec, options);
  expect(first.features.find(({ id }) => id === 'top-right')?.data?.population).toBe(4);
  expect(last.features.find(({ id }) => id === 'top-right')?.data?.population).toBe(8);
  expect(first.lineMarks.map(({ key, curve }) => [key, curve])).toEqual([
    ['20,30|70,60', 'straight'],
  ]);
  expect(first.lineMarks).toEqual(last.lineMarks);
});

it('rejects a non-array nominal color domain instead of throwing', () => {
  const errors = [5, {}].map((domain) =>
    mapCompileErrors(
      {
        ...base,
        lines: {
          ...startEnd,
          color: { type: 'nominal', field: 'g', scale: { domain } } as never,
          data: [{ x: 20, y: 30, x2: 70, y2: 60, g: 'x' }],
        },
      },
      options,
    ),
  );
  expect(errors).toEqual([
    ['Expected array at /lines/color/scale/domain, got 5'],
    ['Expected array at /lines/color/scale/domain, got an object'],
  ]);
});

it.each(
  sizes,
)('refits bundled cubics and bounds their rendered extent at $width px with $axisTick px ticks', ({
  width,
  axisTick,
}) => {
  const rows = [
    { x: 40, y: 50, x2: 250, y2: 50 },
    { x: 40, y: 50, x2: 240, y2: 20 },
  ];
  const map: GeoMapSpec = {
    ...base,
    theme: { fonts: { sizes: { axisTick } } },
    lines: { ...startEnd, bundle: true, data: rows },
  };
  const dimensions = { width, height: 260 };
  const plain = compileGeoMap(
    { ...map, lines: { ...startEnd, data: [{ x: 40, y: 50, x2: 70, y2: 50 }] } },
    dimensions,
  );
  const layout = compileGeoMap(map, dimensions);
  expect(layout.lineMarks.map(({ key }) => key)).toEqual(['40,50|250,50', '40,50|240,20']);
  expect(layout.warnings).toEqual([]);
  expect(layout.features[0].bounds.width).toBeLessThan(plain.features[0].bounds.width);
  const [first, second] = layout.lineMarks;
  expect(
    Math.hypot(first.cubic![0].x - second.cubic![0].x, first.cubic![0].y - second.cubic![0].y),
  ).toBeCloseTo(0.75, 9);
  for (const mark of layout.lineMarks) {
    const vertices = mark.shape
      .split(/[MLZ\s]+/)
      .filter(Boolean)
      .map(Number);
    const xs = vertices.filter((_, i) => i % 2 === 0);
    const ys = vertices.filter((_, i) => i % 2 === 1);
    const bounds = lineMarkBounds(mark);
    expect(bounds).toEqual({
      x: Math.min(...xs) - 1,
      y: Math.min(...ys) - 1,
      width: Math.max(...xs) - Math.min(...xs) + 2,
      height: Math.max(...ys) - Math.min(...ys) + 2,
    });
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(layout.area.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(layout.area.height);
  }
});

it.each(sizes)('steers the size key clear of a bundled fan at $width px with $axisTick px ticks', ({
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

it('preserves bundled controls across playback frame compiles', () => {
  const lines: GeoMapLinesLayer = {
    ...startEnd,
    bundle: true,
    data: [
      { x: 20, y: 30, x2: 70, y2: 60 },
      { x: 20, y: 30, x2: 75, y2: 50 },
    ],
  };
  const spec: GeoMapSpec = {
    ...base,
    data: [
      { id: 'top-right', population: 4, year: 2020 },
      { id: 'top-right', population: 8, year: 2022 },
      { id: 'bottom-left', population: 2, year: 2020 },
      { id: 'bottom-left', population: 2, year: 2022 },
    ],
    encoding: { key: { type: 'nominal', field: 'id' }, color: field('population') },
    lines,
  };
  const timed = {
    ...spec,
    encoding: { ...spec.encoding, time: { type: 'ordinal', field: 'year' } },
  };
  const first = compileGeoMap(timed, { ...options, playbackT: 0 });
  const last = compileGeoMap(timed, options);
  expect(
    [first, last].map(
      (layout) => layout.features.find(({ id }) => id === 'top-right')?.data?.population,
    ),
  ).toEqual([4, 8]);
  expect(first.lineMarks).toEqual(last.lineMarks);
  expect(first.lineMarks.map(({ key }) => key)).toEqual(['20,30|70,60', '20,30|75,50']);
  const [a, b] = first.lineMarks.map(({ cubic }) => cubic![0]);
  expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(0.75, 9);
});

it.each(sizes)('keeps arcs that leave a bundle after refit at $width px with $axisTick px ticks', ({
  width,
  axisTick,
}) => {
  const dimensions = { width, height: 400 };
  const map: GeoMapSpec = {
    ...base,
    theme: { fonts: { sizes: { axisTick } } },
  };
  const {
    features: [{ bounds }],
  } = compileGeoMap(
    { ...map, lines: { ...startEnd, data: [{ x: 40, y: 50, x2: 60, y2: 50 }] } },
    dimensions,
  );
  const scale = bounds.width / 10;
  const y = -bounds.y / scale;
  // The first fit leaves 40.01 px after the gaps, just enough to bundle 10 px of strokes.
  const row = { x: 50, y, x2: 50 + 45.01 / scale, y2: y, trips: 5 };
  const lines: GeoMapLinesLayer = {
    ...startEnd,
    key: { field: 'id', type: 'nominal' },
    size: { ...field('trips'), scale: { range: [5, 5] } },
    bundle: true,
    data: [
      { ...row, id: 'first' },
      { ...row, id: 'second' },
    ],
  };
  const layout = compileGeoMap({ ...map, lines }, dimensions);
  expect(layout.lineMarks.map(({ key }) => key)).toEqual(['first', 'second']);
  expect(layout.warnings).toEqual([]);
  const [first, second] = layout.lineMarks;
  expect(first.centerline).toBe(second.centerline);
  for (const mark of layout.lineMarks) {
    expect(lineMarkBounds(mark).y).toBeGreaterThanOrEqual(0);
  }
});

it.each(sizes)('fits the fixed width of a wide trunk at $width px with $axisTick px ticks', ({
  width,
  axisTick,
}) => {
  const rows = Array.from({ length: 6 }, (_, i) => ({
    id: `line ${i}`,
    x: 0,
    y: 130,
    x2: 240,
    y2: 130,
    trips: 5,
  }));
  const layout = compileGeoMap(
    {
      ...base,
      theme: { fonts: { sizes: { axisTick } } },
      lines: {
        ...startEnd,
        key: { field: 'id', type: 'nominal' },
        bundle: true,
        data: rows,
        size: { ...field('trips'), scale: { range: [5, 5] } },
      },
    },
    { width, height: 260 },
  );
  expect(layout.lineMarks.map(({ key, strokeWidth }) => [key, strokeWidth])).toEqual(
    rows.map(({ id }) => [id, 5]),
  );
  expect(layout.warnings).toEqual([]);
  const firstY = layout.lineMarks[0].cubic![0].y;
  expect(layout.lineMarks.map(({ cubic }) => cubic![0].y - firstY)).toEqual([
    0, 1.25, 2.5, 3.75, 5, 6.25,
  ]);
  for (const mark of layout.lineMarks) {
    const bounds = lineMarkBounds(mark);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(layout.area.height);
  }
});

it('preserves the arrow on a singleton immediately above the minimum length', () => {
  const plain = compileGeoMap(
    {
      ...base,
      lines: { ...startEnd, data: [{ x: 40, y: 50, x2: 60, y2: 50 }] },
    },
    options,
  );
  const scale = plain.features[0].bounds.width / 10;
  const lines: GeoMapLinesLayer = {
    ...startEnd,
    arrow: true,
    data: [{ x: 40, y: 50, x2: 40 + 7.796811 / scale, y2: 50 }],
  };
  const singleton = compileGeoMap({ ...base, lines }, options);
  const bundled = compileGeoMap({ ...base, lines: { ...lines, bundle: true } }, options);
  const [mark] = singleton.lineMarks;
  const head = mark.head!;
  expect(head[1]).toEqual({
    x: expect.closeTo(mark.x2, 2),
    y: expect.closeTo(mark.y2, 2),
  });
  expect(mark.shape).toContain(head.map(({ x, y }) => `L ${x} ${y}`).join(' '));
  expect(bundled.lineMarks).toEqual(singleton.lineMarks);
});

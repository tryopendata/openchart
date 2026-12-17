/**
 * Flow shapes: tapered bodies, integrated arrowheads, dateline seams, and bundling routes
 * into shared trunks, including refits across the layout sweep and playback frames.
 */
import type { GeoMapLineMark, GeoMapLinesLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import world from 'world-atlas/countries-110m.json';
import { irsStateFlows } from '../../../../../examples/src/data/irs-state-flows';
import { compileGeoMap } from '../../compile';
import { cubicPath, flowShapeFromPath, flowStartWidth, lineMarkBounds } from '../line-geometry';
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
  pathCoordinates,
  layoutSweep as sizes,
  spec,
  coordinateFieldEnds as startEnd,
  stateGeo,
  warning,
} from './lines-compile.test-support';

it('bundles the California IRS routes by projected direction and keeps the draw order and widths', () => {
  const lines: GeoMapLinesLayer = {
    ...featureEnds,
    size: { ...measure('people'), title: 'People', format: ',' },
    arrow: true,
    data: irsStateFlows.data,
  };
  const map = spec(lines, { ...stateGeo, idField: 'name' });
  const size = { width: 680, height: 420 };
  const unbundled = compileGeoMap(map, size);
  const bundled = compileGeoMap({ ...map, lines: { ...lines, bundle: true } }, size);
  const order = ({ lineMarks }: typeof bundled) =>
    lineMarks.map(({ key, strokeWidth, animationIndex }) => [key, strokeWidth, animationIndex]);
  expect(order(bundled)).toEqual(order(unbundled));
  expect(bundled.warnings).toEqual(unbundled.warnings);

  const routes = bundled.lineMarks.filter(({ data }) => data.from === 'California');
  expect(routes.map(({ data }) => data.to)).toEqual(['Texas', 'Arizona', 'Nevada', 'Washington']);
  const controls = routes.map(({ cubic }) => {
    const [p0, p1] = cubic!;
    return { x: p1.x - p0.x, y: p1.y - p0.y };
  });
  // Texas and Arizona are at 23.8° and 31.6°. Nevada and Washington are at
  // −55.3° and −79.9°. The two pairs pass the angular and width limits.
  for (const [first, second] of [
    [0, 1],
    [2, 3],
  ]) {
    expect(controls[first]).toEqual({
      x: expect.closeTo(controls[second].x, 9),
      y: expect.closeTo(controls[second].y, 9),
    });
    const [a, b] = [routes[first], routes[second]];
    const closestEdges = Math.min(
      ...originEdges(a).flatMap(([x, y]) =>
        originEdges(b).map(([u, v]) => Math.hypot(x - u, y - v)),
      ),
    );
    expect(closestEdges).toBeLessThanOrEqual(0.05);
  }
  expect(controls[0].y).toBeGreaterThan(0);
  expect(controls[2].y).toBeLessThan(0);
  for (const mark of bundled.lineMarks) {
    expect(mark.shape).toMatch(/^M .* Z$/);
    expect(mark.startWidth).toBe(flowStartWidth(mark.strokeWidth));
    expect(pathCoordinates(mark.centerline)).toEqual(mark.cubic!.flatMap(({ x, y }) => [x, y]));
    expectCubicRoundTrip(mark);
    expect(mark.shape).not.toMatch(/NaN|Infinity/);
    const coordinates = pathCoordinates(mark.shape);
    const xs = coordinates.filter((_, i) => i % 2 === 0);
    const ys = coordinates.filter((_, i) => i % 2 === 1);
    expect(lineMarkBounds(mark)).toEqual({
      x: Math.min(...xs) - 1,
      y: Math.min(...ys) - 1,
      width: Math.max(...xs) - Math.min(...xs) + 2,
      height: Math.max(...ys) - Math.min(...ys) + 2,
    });
  }
});

function originEdges(mark: GeoMapLineMark) {
  const points = pathCoordinates(mark.shape);
  return [points.slice(0, 2), points.slice(-2)];
}

it('compiles a continuous taper across the dateline with a single destination head', () => {
  const { lineMarks, warnings } = compileGeoMap(
    spec(
      {
        ...coordinateEnds,
        arrow: true,
        curve: 'great-circle',
        data: [{ x: 165, y: 0, x2: -150, y2: 0 }],
      },
      { features: world, objectKey: 'countries', projection: 'equalEarth' },
    ),
    options,
  );
  expect(warnings).toEqual([]);
  expect(lineMarks.map(({ key, curve }) => [key, curve])).toEqual([
    ['165,0|-150,0', 'great-circle'],
  ]);
  const [mark] = lineMarks;
  const [east, west] = mark.shape.split(' Z').filter(Boolean).map(pathCoordinates);
  expect(mark.shape).toMatch(/^M [^Z]+Z M [^Z]+Z$/);
  const [eastEnd] = east.slice(east.length / 2 - 2, east.length / 2);
  const eastWidth =
    Math.max(...east.filter((_, i) => i % 2 === 1 && east[i - 1] === eastEnd)) -
    Math.min(...east.filter((_, i) => i % 2 === 1 && east[i - 1] === eastEnd));
  const westWidth = Math.abs(west[1] - west[west.length - 1]);
  expect(eastWidth).toBeCloseTo(westWidth, 1);
  expect(westWidth).toBeGreaterThan(mark.startWidth);
  expect(westWidth).toBeLessThan(mark.strokeWidth);
  const [x, y] = pathCoordinates(mark.centerline).slice(-2);
  expect(mark.head?.[1]).toEqual({ x: expect.closeTo(x, 2), y: expect.closeTo(y, 2) });
  const head = mark.head!.flatMap(({ x, y }) => [x, y]);
  const firstCorner = west.findIndex(
    (value, i) => i % 2 === 0 && value === head[0] && west[i + 1] === head[1],
  );
  expect(west.slice(firstCorner, firstCorner + head.length)).toEqual(head);
});

it('keeps three arrivals ten degrees apart on their unbundled arcs', () => {
  const lines: GeoMapLinesLayer = {
    ...coordinateEnds,
    key,
    arrow: true,
    data: [0, 10, 20].map((degrees) => {
      const angle = (degrees * Math.PI) / 180;
      return {
        id: `arrival-${degrees}`,
        x: 60 - 50 * Math.cos(angle),
        y: 20 + 50 * Math.sin(angle),
        x2: 60,
        y2: 20,
      };
    }),
  };
  const plain = compileGeoMap(spec(lines), options).lineMarks;
  const bundled = compileGeoMap(spec({ ...lines, bundle: true }), options).lineMarks;
  expect(plain.map(({ key }) => key)).toEqual(['arrival-0', 'arrival-10', 'arrival-20']);
  expect(bundled).toEqual(plain);
});

function expectCubicRoundTrip(mark: GeoMapLineMark) {
  const { key, centerline, shape, head, cubic, strokeWidth, startWidth } = mark;
  const rebuilt = cubicPath(cubic!);
  expect(rebuilt, key).toBe(centerline);
  expect(flowShapeFromPath(rebuilt, { width: strokeWidth, startWidth, arrow: true }), key).toEqual({
    shape,
    head,
  });
}

it('keeps the centerline, length and integrated head on a fixed projection', () => {
  const routes = (['straight', 'arc'] as const).map((curve) => {
    const { lineMarks } = compileGeoMap(
      spec({
        ...coordinateEnds,
        curve,
        arrow: true,
        data: [{ x: 10, y: 5, x2: 40, y2: 5 }],
      }),
      { width: 220, height: 100 },
    );
    return lineMarks.map(({ centerline, head, length, strokeWidth }) => ({
      centerline: pathCoordinates(centerline),
      head,
      length,
      strokeWidth,
    }));
  });
  // Both cubics divide the 115px span into thirds. Only the arc's controls
  // rise two thirds of the quadratic bend above the 40px baseline.
  const centerline = (y: number) =>
    [42.5, 40, 42.5 + 115 / 3, y, 157.5 - 115 / 3, y, 157.5, 40].map((v) => expect.closeTo(v, 6));
  expect(routes).toEqual([
    [
      {
        centerline: centerline(40),
        head: [
          // The corners land halfway between hundredths before path rounding.
          { x: 150.5, y: expect.closeTo(37.025, 1) },
          { x: 157.5, y: 40 },
          { x: 150.5, y: expect.closeTo(42.975, 1) },
        ],
        length: 115,
        strokeWidth: 2,
      },
    ],
    [
      {
        centerline: centerline(40 - (2 / 3) * 0.2 * 115),
        head: [
          { x: expect.any(Number), y: expect.any(Number) },
          { x: 157.5, y: 40 },
          { x: expect.any(Number), y: expect.any(Number) },
        ],
        length: expect.closeTo(117.996929, 6),
        strokeWidth: 2,
      },
    ],
  ]);
});

it.each([
  'arc',
  'straight',
] as const)('rebuilds every IRS %s filled shape from its cubic', (curve) => {
  const map = spec(
    { ...featureEnds, size: measure('people'), curve, arrow: true, data: irsStateFlows.data },
    { ...stateGeo, idField: 'name' },
  );
  const { lineMarks } = compileGeoMap(map, { width: 680, height: 420 });
  expect(lineMarks.map(({ data }) => data)).toEqual(irsStateFlows.data);
  for (const mark of lineMarks) expectCubicRoundTrip(mark);
});

it('rebuilds shared-trunk and standalone arcs from their cubics and flags the trunk members', () => {
  const { lineMarks } = compileGeoMap(
    spec({
      ...coordinateEnds,
      key,
      arrow: true,
      bundle: true,
      size: { ...measure('value'), scale: { range: [3, 3] } },
      data: [
        { id: 'first', x: 10, y: 10, x2: 40, y2: 15, value: 10 },
        { id: 'second', x: 10, y: 10, x2: 42, y2: 10, value: 10 },
        { id: 'standalone', x: 10, y: 30, x2: 40, y2: 35, value: 10 },
      ],
    }),
    options,
  );
  for (const mark of lineMarks) expectCubicRoundTrip(mark);
  expect(lineMarks.map(({ key, bundled }) => [key, bundled])).toEqual([
    ['first', true],
    ['second', true],
    ['standalone', undefined],
  ]);
});

it.each([
  'straight',
  'great-circle',
] as const)('draws %s unbundled and reports one bundle warning', (curve) => {
  const geo = curve === 'straight' ? inlineGeo : { ...stateGeo, projection: 'equalEarth' as const };
  const lines: GeoMapLinesLayer = {
    ...coordinateEnds,
    curve,
    data: [
      { x: 5, y: 5, x2: 35, y2: 5 },
      { x: 5, y: 5, x2: 45, y2: 5 },
    ],
  };
  const plain = compileGeoMap(spec(lines, geo), options);
  const bundled = compileGeoMap(spec({ ...lines, bundle: true }, geo), options);
  expect(bundled.lineMarks).toEqual(plain.lineMarks);
  expect(bundled.lineMarks.map(({ curve, cubic, key }) => [key, curve, cubic?.length])).toEqual(
    ['5,5|35,5', '5,5|45,5'].map((key) => [key, curve, curve === 'straight' ? 4 : undefined]),
  );
  expect(bundled.warnings).toEqual([
    ...plain.warnings,
    expect.objectContaining({ code: 'LINE_BUNDLE_IGNORED', context: { curve } }),
  ]);
});

it('honors the authored non-arc request when great circles fall back to arcs', () => {
  const lines: GeoMapLinesLayer = {
    ...featureEnds,
    curve: 'great-circle',
    data: [
      { from: '06', to: '48' },
      { from: '06', to: '48' },
    ],
  };
  const plain = compileGeoMap(spec(lines, stateGeo), options);
  const bundled = compileGeoMap(spec({ ...lines, bundle: true }, stateGeo), options);
  expect(bundled.lineMarks).toEqual(plain.lineMarks);
  expect(bundled.warnings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ code: 'LINE_CURVE_FALLBACK' }),
      expect.objectContaining({ code: 'LINE_BUNDLE_IGNORED', context: { curve: 'great-circle' } }),
    ]),
  );
});

it('warns about bundling straight paths before an empty layer has rows', () => {
  const layout = compileGeoMap(
    spec({ ...coordinateEnds, curve: 'straight', bundle: true, data: [] }),
    options,
  );
  expect(layout.lineMarks).toEqual([]);
  expect(layout.warnings).toEqual([
    expect.objectContaining({ code: 'LINE_BUNDLE_IGNORED', context: { curve: 'straight' } }),
  ]);
});

it('keeps subpixel flow origins within the authored destination widths', () => {
  const layout = compileGeoMap(
    spec({
      ...featureEnds,
      curve: 'straight',
      size: { ...measure('amount'), scale: { domain: [0, 100], range: [0.2, 0.5] } },
      data: [
        { from: 'A', to: 'B', amount: 0 },
        { from: 'B', to: 'A', amount: 100 },
      ],
    }),
    options,
  );
  expect(
    layout.lineMarks.map(({ key, strokeWidth, startWidth, centerline, shape }) => ({
      key,
      widths: [startWidth, strokeWidth],
      hasFullWidthOutline:
        shape ===
        flowShapeFromPath(centerline, { width: strokeWidth, startWidth: strokeWidth, arrow: false })
          .shape,
    })),
  ).toEqual([
    { key: 'B|A', widths: [0.5, 0.5], hasFullWidthOutline: true },
    { key: 'A|B', widths: [0.2, 0.2], hasFullWidthOutline: true },
  ]);
});

it.each([
  false,
  true,
])('keeps zero-width rows inspectable with empty fills, bundle %s', (bundle) => {
  const row = { x: 5, y: 5, x2: 45, y2: 5, amount: 0 };
  const lines: GeoMapLinesLayer = {
    ...coordinateEnds,
    size: { ...measure('amount'), scale: { range: [0, 0] } },
    bundle,
    arrow: true,
    data: [row, { ...row }, { ...row, x2: 42, y2: 20 }],
  };
  const layout = compileGeoMap(spec(lines), options);
  expect(layout.warnings).toEqual([]);
  expect(
    layout.lineMarks.map(({ key, strokeWidth, startWidth, shape, head, aria }) => [
      key,
      strokeWidth,
      startWidth,
      shape,
      head,
      aria.label,
    ]),
  ).toEqual([
    ['5,5|45,5', 0, 0, '', undefined, '5, 5 to 45, 5: 0'],
    ['5,5|45,5#2', 0, 0, '', undefined, '5, 5 to 45, 5: 0'],
    ['5,5|42,20', 0, 0, '', undefined, '5, 5 to 42, 20: 0'],
  ]);
  const [first, second, third] = layout.lineMarks;
  expect(second.cubic).toEqual(first.cubic);
  // Bundled, the third route leaves along the shared trunk; unbundled, it leaves on its own arc.
  const sharesTrunk = (a: GeoMapLineMark, b: GeoMapLineMark) =>
    a
      .cubic!.slice(0, 2)
      .every(({ x, y }, index) => x === b.cubic![index].x && y === b.cubic![index].y);
  expect(sharesTrunk(third, first)).toBe(bundle);
  for (const mark of layout.lineMarks) {
    expect(pathCoordinates(mark.centerline)).toEqual(mark.cubic!.flatMap(({ x, y }) => [x, y]));
    expectCubicRoundTrip(mark);
    expect(Object.values(lineMarkBounds(mark)).every(Number.isFinite)).toBe(true);
  }
});

it('bundles only on the root view and keeps inset-end placement warnings', () => {
  const layout = compileGeoMap(
    spec(
      {
        ...featureEnds,
        bundle: true,
        data: [
          { from: '06', to: '48' },
          { from: '06', to: '48' },
          { from: '06', to: '02' },
        ],
      },
      { ...stateGeo, insets: [{ ...alaska, featureIds: [...alaska.featureIds] }] },
    ),
    options,
  );
  const [first, second] = layout.lineMarks;
  expect(layout.lineMarks.map(({ key }) => key)).toEqual(['06|48', '06|48#2']);
  expect(
    Math.hypot(first.cubic![0].x - second.cubic![0].x, first.cubic![0].y - second.cubic![0].y),
  ).toBeCloseTo(0.75, 9);
  expect(layout.views?.map(({ viewId, lineMarks }) => [viewId, lineMarks])).toEqual([
    ['root', layout.lineMarks],
    ['alaska', undefined],
  ]);
  expect(layout.warnings.filter(({ code }) => code !== 'NULL_PROJECTION')).toEqual([
    expect.objectContaining({ code: 'MAP_LINES_VIEWS' }),
    warning(['06|02']),
  ]);
});

it('marks every line of an arrow layer, even one too short for a head', () => {
  const data = [
    { x: 0, y: 5, x2: 50, y2: 5 },
    { x: 20, y: 5, x2: 20.2, y2: 5 },
  ];
  const withArrows = compileGeoMap(spec({ ...coordinateEnds, data, arrow: true }), options);
  const [long, short] = withArrows.lineMarks;
  expect(long.head).toBeDefined();
  expect(short.head).toBeUndefined();
  expect(withArrows.lineMarks.map((mark) => mark.arrow)).toEqual([true, true]);

  const plain = compileGeoMap(spec({ ...coordinateEnds, data }), options);
  expect(plain.lineMarks.map((mark) => mark.arrow)).toEqual([false, false]);
});

describe('lines on an identity map with islands in two corners', () => {
  const options = { width: 450, height: 450 };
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

  it.each(
    sizes,
  )('keeps arcs that leave a bundle after refit at $width px with $axisTick px ticks', ({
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
});

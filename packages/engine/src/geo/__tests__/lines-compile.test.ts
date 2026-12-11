import type { GeoMapLineMark, GeoMapLinesLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import states from 'us-atlas/states-10m.json';
import { expect, it } from 'vitest';
import world from 'world-atlas/countries-110m.json';
import { irsStateFlows } from '../../../../../examples/src/data/irs-state-flows';
import { compileGeoMap } from '../compile-geo-map';
import { cubicLineGeometry, flowStartWidth, lineMarkBounds } from '../line-geometry';

const options = { width: 800, height: 500 };
const channel = (field: string) => ({ field, type: 'nominal' as const });
const measure = (field: string) => ({ field, type: 'quantitative' as const });
const featureEnds = { feature: channel('from'), feature2: channel('to') };
const coordinateEnds = {
  longitude: measure('x'),
  latitude: measure('y'),
  longitude2: measure('x2'),
  latitude2: measure('y2'),
};
const key = channel('id');
const alaska = {
  id: 'alaska',
  label: 'Alaska',
  featureIds: ['02'],
  placement: 'bottom-left',
  width: 150,
} as const;

function square(id: string, x: number): GeoJSON.Feature {
  return {
    type: 'Feature',
    id,
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x, 0],
          [x, 10],
          [x + 10, 10],
          [x + 10, 0],
          [x, 0],
        ],
      ],
    },
  };
}

const boundaries: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [square('A', 0), square('B', 40)],
};
const inlineGeo: GeoMapSpec['geo'] = { features: boundaries, projection: 'identity' };
const stateGeo: GeoMapSpec['geo'] = {
  features: states,
  objectKey: 'states',
  projection: 'albersUsa',
};

function spec(lines: GeoMapLinesLayer, geo = inlineGeo): GeoMapSpec {
  return { type: 'map', data: [], encoding: {}, geo, lines };
}

const warning = (keys: string[]) => ({
  code: 'UNPLACED_LINES',
  message: `${keys.length} flow line row(s) could not be drawn. Keys: ${keys.slice(0, 5).join(', ')}${keys.length > 5 ? ` (and ${keys.length - 5} more)` : ''}.`,
  context: { count: keys.length, keys: keys.slice(0, 5) },
});

it('draws lines on an inline, lines-only basemap without join warnings', () => {
  const layout = compileGeoMap(spec({ ...featureEnds, data: [{ from: 'A', to: 'B' }] }), options);
  const [line] = layout.lineMarks;
  expect(layout.views).toBeUndefined();
  expect(layout.lineMarks).toEqual([
    {
      type: 'map-line',
      key: 'A|B',
      arrow: false,
      curve: 'arc',
      path: expect.stringMatching(/^M .* C /),
      centerline: line.path,
      shape: expect.stringMatching(/^M .* Z$/),
      startWidth: 0.75,
      cubic: Array.from({ length: 4 }, () => ({ x: expect.any(Number), y: expect.any(Number) })),
      length: expect.any(Number),
      x1: expect.any(Number),
      y1: expect.any(Number),
      x2: expect.any(Number),
      y2: expect.any(Number),
      stroke: layout.theme.colors.categorical[0],
      strokeWidth: 2,
      strokeOpacity: 0.85,
      casing: expect.any(String),
      data: { from: 'A', to: 'B' },
      aria: { label: 'A to B' },
      animationIndex: 0,
    },
  ]);
  expect(line.x1).toBeLessThan(line.x2);
  expect(layout.features.map(({ id, noData }) => [id, noData])).toEqual([
    ['A', undefined],
    ['B', undefined],
  ]);
  expect(layout.warnings).toEqual([]);
  expect([
    layout.lineSizeLegend,
    layout.lineCategoricalLegend,
    layout.lineContinuousLegend,
  ]).toEqual([null, null, null]);
});

it('draws albersUsa great circles as arcs on the root view, leaving the inset empty', () => {
  const layout = compileGeoMap(
    spec(
      {
        ...featureEnds,
        curve: 'great-circle',
        data: [
          { from: '06', to: '48' },
          { from: '02', to: '48' },
        ],
      },
      { ...stateGeo, insets: [{ ...alaska, featureIds: [...alaska.featureIds] }] },
    ),
    options,
  );
  expect(layout.lineMarks.map(({ key, curve, path }) => [key, curve, path])).toEqual([
    ['06|48', 'arc', expect.stringMatching(/^M [^MC]+ C [^MC]+$/)],
  ]);
  expect(layout.views?.map(({ viewId, lineMarks }) => [viewId, lineMarks])).toEqual([
    ['root', layout.lineMarks],
    ['alaska', undefined],
  ]);
  expect(layout.warnings.filter(({ code }) => code !== 'NULL_PROJECTION')).toEqual([
    expect.objectContaining({ code: 'MAP_LINES_VIEWS' }),
    expect.objectContaining({
      code: 'LINE_CURVE_FALLBACK',
      context: { curve: 'great-circle', projection: 'albersUsa' },
    }),
    warning(['02|48']),
  ]);
});

it('uses straight paths for planar great circles and warns once', () => {
  const layout = compileGeoMap(
    spec({
      ...featureEnds,
      curve: 'great-circle',
      data: [
        { from: 'A', to: 'B' },
        { from: 'B', to: 'A' },
      ],
    }),
    options,
  );
  // Straight chords that stop 2.5 px short of each anchor.
  const gapped = ({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) => {
    const t = 2.5 / Math.hypot(x2 - x1, y2 - y1);
    return `M ${x1 + (x2 - x1) * t} ${y1 + (y2 - y1) * t} L ${x2 - (x2 - x1) * t} ${y2 - (y2 - y1) * t}`;
  };
  expect(layout.lineMarks.map(({ curve, path }) => [curve, path])).toEqual(
    layout.lineMarks.map((mark) => ['straight', gapped(mark)]),
  );
  expect(layout.lineMarks.map(({ key }) => key)).toEqual(['A|B', 'B|A']);
  expect(layout.warnings.map(({ code }) => code)).toEqual(['LINE_CURVE_FALLBACK']);
});

it('uses zero-based widths, draws widest first, and gives ties their input order', () => {
  const lines = {
    ...featureEnds,
    key,
    size: measure('count'),
    data: [
      { id: 'zero', from: 'A', to: 'B', count: 0 },
      { id: 'large', from: 'B', to: 'A', count: 20 },
      { id: 'medium', from: 'A', to: 'B', count: 10 },
      { id: 'also large', from: 'A', to: 'B', count: 20 },
    ],
  };
  const widths = (layer: GeoMapLinesLayer) =>
    compileGeoMap(spec(layer), options).lineMarks.map(({ key, strokeWidth, animationIndex }) => [
      key,
      strokeWidth,
      animationIndex,
    ]);
  expect(widths(lines)).toEqual([
    ['large', 10, 0],
    ['also large', 10, 1],
    ['medium', 5.5, 2],
    ['zero', 1, 3],
  ]);
  expect(widths({ ...lines, data: lines.data.filter(({ count }) => count > 0) })).toEqual([
    ['large', 10, 0],
    ['also large', 10, 1],
    ['medium', 5.5, 2],
  ]);
  expect(
    widths({ ...lines, size: { ...lines.size, scale: { domain: [0, 40], range: [2, 10] } } }),
  ).toEqual([
    ['large', 6, 0],
    ['also large', 6, 1],
    ['medium', 4, 2],
    ['zero', 2, 3],
  ]);
});

it('paints fixed, first-seen categorical, authored domain, and quantitative quantile colors', () => {
  const data = [
    { id: 'one', from: 'A', to: 'B', group: 'west', amount: 0 },
    { id: 'two', from: 'B', to: 'A', group: 'east', amount: 1 },
    { id: 'three', from: 'A', to: 'B', group: 'west', amount: 2 },
    { id: 'four', from: 'A', to: 'B', group: 'east', amount: 100 },
    { id: 'unknown', from: 'B', to: 'A', group: 'east', amount: null },
  ];
  const palette = ['#112233', '#eeeeee'];
  const render = (color: GeoMapLinesLayer['color']) =>
    compileGeoMap(spec({ ...featureEnds, key, data, color }), options);
  const strokes = ({ lineMarks }: ReturnType<typeof render>) =>
    lineMarks.map(({ stroke }) => stroke);
  const [low, high] = palette;
  expect(strokes(render({ value: '#123456' }))).toEqual(data.map(() => '#123456'));
  const defaults = render(channel('group'));
  const [first, second] = defaults.theme.colors.categorical;
  expect(strokes(defaults)).toEqual([first, second, first, second, second]);
  expect(
    strokes(
      render({
        ...channel('group'),
        type: 'ordinal',
        scale: { domain: ['east', 'west'], range: palette },
      }),
    ),
  ).toEqual([high, low, high, low, low]);
  const quantitative = render({ ...measure('amount'), scale: { range: palette } });
  expect(strokes(quantitative)).toEqual([
    low,
    low,
    high,
    high,
    quantitative.theme.colors.mapNoDataFill ?? quantitative.theme.colors.neutral[100],
  ]);
});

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

it('gives lines their own labels, tooltips, table rows, and generated description', () => {
  const lines = {
    ...featureEnds,
    size: { ...measure('count'), title: 'Passengers', format: ',.1f' },
    color: channel('service'),
    data: [{ from: 'A', to: 'B', count: 1234.5, service: 'Rail', operator: 'Local' }],
  };
  const map = { ...spec(lines), locale: 'de-DE' };
  const layout = compileGeoMap(map, options);
  expect(layout.lineMarks.map(({ aria }) => aria)).toEqual([{ label: 'A to B: 1.234,5' }]);
  expect(layout.a11y).toEqual({
    altText: 'Map showing 2 regions with 1 flow line',
    dataTableFallback: [['A', 'B', '1.234,5', 'Rail']],
    keyboardNavigable: true,
    role: 'img',
  });
  const descriptor = (l: ReturnType<typeof compileGeoMap>) => l.tooltipDescriptors.get('line:A|B');
  expect(descriptor(layout)).toEqual({
    fields: [
      { label: 'Start', value: 'A', role: 'value', source: { field: 'from', channel: 'feature' } },
      { label: 'End', value: 'B', role: 'value', source: { field: 'to', channel: 'feature2' } },
      {
        label: 'Passengers',
        value: '1.234,5',
        role: 'value',
        source: { field: 'count', channel: 'size' },
      },
      {
        label: 'service',
        value: 'Rail',
        role: 'value',
        source: { field: 'service', channel: 'color' },
      },
    ],
  });
  const custom = compileGeoMap(
    { ...map, lines: { ...lines, tooltip: [channel('operator'), lines.size] } },
    options,
  );
  expect(descriptor(custom)).toEqual({
    fields: [
      {
        label: 'operator',
        value: 'Local',
        role: 'value',
        source: { field: 'operator', channel: 'tooltip' },
      },
      {
        label: 'Passengers',
        value: '1.234,5',
        role: 'value',
        source: { field: 'count', channel: 'tooltip' },
      },
    ],
  });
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
  const [x, y, cx, cy, dx, dy, x2, y2] = mark.path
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

it('keeps duplicate endpoint keys stable after an unrelated row is inserted', () => {
  const rows = [
    { from: 'A', to: 'B' },
    { from: 'A', to: 'B' },
  ];
  const keys = (data: GeoMapLinesLayer['data']) =>
    compileGeoMap(spec({ ...featureEnds, data }), options).lineMarks.map(({ key }) => key);
  expect(keys(rows)).toEqual(['A|B', 'A|B#2']);
  expect(keys([{ from: 'B', to: 'A' }, ...rows])).toEqual(['B|A', 'A|B', 'A|B#2']);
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
    expect(`${mark.path} ${mark.arrowPath ?? ''}`).not.toMatch(/NaN|Infinity/);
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
  expect(pathCoordinates(mark.path).slice(-2)).not.toEqual([x, y]);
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

const pathCoordinates = (path: string) =>
  path
    .split(/[MCLZ\s]+/)
    .filter(Boolean)
    .map(Number);

function expectCubicRoundTrip({ key, path, arrowPath, cubic, strokeWidth }: GeoMapLineMark) {
  // Every fixture requests arrows, even if compilation accidentally omits one.
  const rebuilt = cubicLineGeometry(...cubic!, { strokeWidth });
  const coordinates = pathCoordinates(path);
  if (path.includes(' L ')) {
    const [x1, y1, x2, y2] = coordinates;
    // Express the visible straight chord as a cubic for the comparison.
    coordinates.splice(
      2,
      0,
      (2 * x1 + x2) / 3,
      (2 * y1 + y2) / 3,
      (x1 + 2 * x2) / 3,
      (y1 + 2 * y2) / 3,
    );
  }
  const rebuiltCoordinates = pathCoordinates(rebuilt.path);
  expect(rebuiltCoordinates, key).toEqual(
    coordinates.map((coordinate) => expect.closeTo(coordinate, 6)),
  );
  expect(rebuilt.arrowPath && pathCoordinates(rebuilt.arrowPath), key).toEqual(
    arrowPath && pathCoordinates(arrowPath).map((coordinate) => expect.closeTo(coordinate, 6)),
  );
}

it('keeps the base legacy path, arrow, controls, length and width on a fixed projection', () => {
  // Keep base values while allowing the last-bit math differences across JS engines.
  const stablePath = (path: string | undefined) =>
    path?.replace(/-?\d+\.\d+/g, (value) => String(Number(Number(value).toFixed(10))));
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
    return lineMarks.map(({ path, arrowPath, cubic, length, strokeWidth }) => ({
      path: stablePath(path),
      arrowPath: stablePath(arrowPath),
      cubic,
      length,
      strokeWidth,
    }));
  });
  expect(routes).toEqual([
    [
      {
        path: 'M 42.5 40 L 150.5 40',
        arrowPath: 'M 157.5 40 L 150.5 42.975 L 150.5 37.025 Z',
        cubic: [
          { x: 42.5, y: 40 },
          { x: 80.83333333333333, y: 40 },
          { x: 119.16666666666666, y: 40 },
          { x: 157.5, y: 40 },
        ],
        length: 108,
        strokeWidth: 2,
      },
    ],
    [
      {
        path: stablePath(
          'M 42.5 40 C 78.65028926844866 25.53988429262053 114.80057853689735 24.71639551594557 150.95086780534604 37.529533669975116',
        ),
        arrowPath: stablePath(
          'M 157.5 40 L 149.89742418037764 40.16314273239609 L 152.10719870468455 34.63870642162879 Z',
        ),
        cubic: [
          { x: 42.5, y: 40 },
          { x: 80.83333333333333, y: 24.666666666666668 },
          { x: 119.16666666666667, y: 24.666666666666668 },
          { x: 157.5, y: 40 },
        ],
        length: 110.99692905227424,
        strokeWidth: 2,
      },
    ],
  ]);
});

it.each([
  'arc',
  'straight',
] as const)('rebuilds every IRS %s path and arrow from its cubic', (curve) => {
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
  if (bundle) expect(third.cubic?.slice(0, 2)).toEqual(first.cubic?.slice(0, 2));
  for (const mark of layout.lineMarks) {
    expect(pathCoordinates(mark.centerline)).toEqual(mark.cubic!.flatMap(({ x, y }) => [x, y]));
    expect(mark.arrowPath).toMatch(/^M .* Z$/);
    expectCubicRoundTrip(mark);
    expect(Object.values(lineMarkBounds(mark, true)).every(Number.isFinite)).toBe(true);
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

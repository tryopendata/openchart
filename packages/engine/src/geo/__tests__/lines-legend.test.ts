import type {
  DesignDiagnostic,
  EncodingChannel,
  GeoMapLayout,
  GeoMapLinesLayer,
  GeoMapSpec,
  Rect,
} from '@opendata-ai/openchart-core';
import { estimateTextWidth } from '@opendata-ai/openchart-core';
import states from 'us-atlas/states-10m.json';
import { expect, it, vi } from 'vitest';
import { compileGeoMap, GEO_MAP_KIND } from '../compile-geo-map';
import { geoMapZoomControlsBounds } from '../layout';
import { lineMarkBounds } from '../line-geometry';
import { pointShapeBounds } from '../point-shapes';
import { mapCompileErrors } from './fixtures/rejection';

const viewport = { width: 680, height: 560 };
const nominal = (field: string): EncodingChannel => ({ field, type: 'nominal' });
const quantitative = (field: string): EncodingChannel => ({ field, type: 'quantitative' });
const lineRows = [
  { from: '06', to: '48', volume: 0, kind: 'Domestic', rate: 10 },
  { from: '48', to: '36', volume: 50, kind: 'Domestic', rate: 20 },
  { from: '36', to: '06', volume: 100, kind: 'International', rate: 40 },
];
const lines: GeoMapLinesLayer = {
  data: lineRows,
  feature: nominal('from'),
  feature2: nominal('to'),
  curve: 'straight',
  size: { ...quantitative('volume'), title: 'Trips' },
  color: {
    ...nominal('kind'),
    title: 'Route type',
    scale: { range: ['#165582', '#903c69'] },
  },
};
const points: NonNullable<GeoMapSpec['points']> = {
  data: [
    { state: '06', kind: 'Origin', rate: 1 },
    { state: '48', kind: 'Hub', rate: 3 },
    { state: '36', kind: 'Destination', rate: 5 },
  ],
  feature: nominal('state'),
  color: { ...nominal('kind'), title: 'Stations' },
};
const stateMap: GeoMapSpec = {
  type: 'map',
  geo: { features: states, objectKey: 'states', projection: 'albersUsa' },
  data: [],
  encoding: {},
  lines,
};

function square(id: string, x: number, width: number, height: number, y = 0): GeoJSON.Feature {
  return {
    type: 'Feature',
    id,
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x, y],
          [x, y + height],
          [x + width, y + height],
          [x + width, y],
          [x, y],
        ],
      ],
    },
  };
}

function inlineMap(height: number): GeoMapSpec {
  return {
    ...stateMap,
    geo: {
      projection: 'identity',
      features: {
        type: 'FeatureCollection',
        features: [square('06', 0, 50, height), square('48', 50, 50, height)],
      },
    },
    lines: {
      ...lines,
      color: undefined,
      data: lineRows.map((row) => ({ ...row, from: '06', to: '48' })),
    },
  };
}

const allLineKeys = (layout: GeoMapLayout) => [
  layout.lineSizeLegend,
  layout.lineCategoricalLegend,
  layout.lineContinuousLegend,
];
const bottom = (box: Rect) => box.y + box.height;
const right = (box: Rect) => box.x + box.width;
const overlaps = (a: Rect, b: Rect) =>
  a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);
const inSvg = (layout: GeoMapLayout, box: Rect) => ({
  ...box,
  x: box.x + layout.area.x,
  y: box.y + layout.area.y,
});

it.each([
  ['default', undefined, [1, 5.5, 10]],
  ['authored', [2, 8], [2, 5, 8]],
] as const)('keys the resolved %s stroke widths and domain', (_, range, widths) => {
  const spec = inlineMap(10);
  const layout = compileGeoMap(
    {
      ...spec,
      lines: {
        ...spec.lines,
        size: { ...lines.size, scale: range ? { range: [...range] } : undefined },
        color: { value: '#165582' },
      },
    },
    viewport,
  );
  expect(layout.views).toBeUndefined();
  const key = layout.lineSizeLegend!;
  expect(key).toMatchObject({ type: 'line-size', title: 'Trips', stroke: '#165582' });
  expect(key.samples.map(({ value, label, strokeWidth }) => [value, label, strokeWidth])).toEqual(
    [0, 50, 100].map((value, index) => [value, String(value), widths[index]]),
  );
  expect(key.samples.map(({ value, strokeWidth }) => [value, strokeWidth])).toEqual(
    layout.lineMarks
      .slice()
      .reverse()
      .map(({ data, strokeWidth }) => [data.volume, strokeWidth]),
  );
});

it.each(['nominal', 'ordinal'] as const)('keys %s stroke colors in the views layout', (type) => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      lines: {
        ...lines,
        color: {
          ...nominal('kind'),
          type,
          title: 'Route type',
          scale: { range: ['#165582', '#903c69'] },
        },
      },
    },
    viewport,
  );
  const key = layout.lineCategoricalLegend!;
  expect(layout.views?.[0].viewId).toBe('root');
  expect(key.textRows?.map(({ text, role }) => [text, role])).toEqual([['Route type', 'title']]);
  expect(key.entries).toEqual([
    { label: 'Domestic', color: '#165582', shape: 'line' },
    { label: 'International', color: '#903c69', shape: 'line' },
  ]);
  expect(layout.views?.[0].lineMarks?.map(({ data, stroke }) => [data.kind, stroke])).toEqual([
    ['International', '#903c69'],
    ['Domestic', '#165582'],
    ['Domestic', '#165582'],
  ]);
  expect(key.bounds.y).toBeLessThan(layout.area.y);
  expect(layout.lineSizeLegend?.stroke).toBe(layout.theme.colors.neutral[400]);
});

const quantitativeLineColor = {
  ...quantitative('rate'),
  title: 'Route rate',
  format: '.1f',
  scale: { range: ['#165582', '#903c69'] },
};

it('uses the same quantile boundary and colors for the line key and marks', () => {
  const layout = compileGeoMap(
    { ...stateMap, lines: { ...lines, color: quantitativeLineColor } },
    viewport,
  );
  const key = layout.lineContinuousLegend!;
  expect(key).toMatchObject({ mode: 'binned' });
  expect(key.textRows?.map(({ text }) => text)).toEqual(['Route rate']);
  expect(key.ticks.map(({ label }) => label)).toEqual(['20.0']);
  expect(key.bins.map(({ color }) => color)).toEqual(['#165582', '#903c69']);
  expect(layout.lineMarks.map(({ data, stroke }) => [data.rate, stroke])).toEqual([
    [40, key.bins[1].color],
    [20, key.bins[1].color],
    [10, key.bins[0].color],
  ]);
});

it.each(
  [330, 360, 680].flatMap((width) =>
    [12, 14].flatMap((font) =>
      (['bottom', 'top', 'right', 'top-left'] as const).map((position) => ({
        width,
        font,
        position,
      })),
    ),
  ),
)('places point and line color keys at $position ($width px, $font px)', ({
  width,
  font,
  position,
}) => {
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
  if (position === 'right') {
    expect(point.bounds.x).toBeGreaterThan(right(layout.area));
    expect(line.bounds.x).toBe(point.bounds.x);
  } else if (position === 'top-left') {
    expect(line.bounds.x).toBeGreaterThan(layout.area.x);
    expect(bottom(line.bounds)).toBeLessThanOrEqual(bottom(layout.area));
  } else {
    expect(overlaps(point.bounds, layout.area)).toBe(false);
    expect(overlaps(line.bounds, layout.area)).toBe(false);
    if (position === 'bottom') {
      const withoutLines = compileGeoMap({ ...spec, lines: undefined }, opts);
      expect(withoutLines.area.height - layout.area.height).toBe(line.bounds.height + 8);
      expect(line.bounds.y - bottom(point.bounds)).toBe(8);
    }
  }
});

it('formats each side-column key with its own breaks and formatter', () => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      data: [
        { id: '06', value: 100 },
        { id: '48', value: 300 },
        { id: '36', value: 500 },
      ],
      encoding: {
        key: nominal('id'),
        color: {
          ...quantitative('value'),
          format: '$.0f',
          scale: { type: 'threshold', domain: [250] },
        },
      },
      legend: { position: 'right' },
      points: {
        ...points,
        color: {
          ...quantitative('rate'),
          format: '+.0f',
          scale: { type: 'threshold', domain: [3] },
        },
      },
      lines: { ...lines, size: undefined, color: quantitativeLineColor },
    },
    viewport,
  );
  const keys = [
    layout.continuousLegend!,
    layout.pointContinuousLegend!,
    layout.lineContinuousLegend!,
  ];
  expect(keys.map((key) => key.position)).toEqual(['right', 'right', 'right']);
  expect(
    keys.map((key) =>
      key.textRows?.filter(({ role }) => role === 'context').map(({ text }) => text),
    ),
  ).toEqual([
    ['< $250', '≥ $250'],
    ['< +3', '≥ +3'],
    ['< 20.0', '≥ 20.0'],
  ]);
  expect(keys.slice(1).map((key, index) => key.bounds.y - bottom(keys[index].bounds))).toEqual([
    16, 16,
  ]);
});

it.each(
  [330, 360, 680, 1100].flatMap((width) => [12, 14].map((font) => ({ width, font }))),
)('keeps a continuous ramp below the point key at $width px with $font px text', ({
  width,
  font,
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
  const position = width >= 680 ? 'bottom-right' : 'top';
  expect([point.position, line.position, line.mode]).toEqual([position, position, 'gradient']);
  expect([line.bounds.x, line.bounds.y]).toEqual([
    point.bounds.x,
    bottom(point.bounds) + (position === 'top' ? 8 : 16),
  ]);
  if (position === 'top') expect(bottom(line.bounds)).toBeLessThan(layout.area.y);
  else expect(bottom(line.bounds)).toBe(bottom(layout.area));
  expect(right(line.bar)).toBe(right(line.bounds));
  expect(
    line.ticks.map(({ x }) => x).every((x) => x >= line.bounds.x && x <= right(line.bounds)),
  ).toBe(true);
});

it.each(
  [330, 360, 680].flatMap((width) =>
    [12, 14].flatMap((font) => [
      { placement: 'clear corner', height: 10, position: 'bottom-right', width, font },
      {
        placement: 'covered corners',
        height: 28800 / (width - (width < 400 ? 60 : 80)),
        position: 'right',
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
  if (position === 'right') expect(union.x).toBeGreaterThan(right(layout.area));
  else expect(bottom(union)).toBeLessThan(bottom(layout.area));
});

it('hides only the line key whose channel sets legend to null', () => {
  const full = compileGeoMap(stateMap, viewport);
  const noWidth = compileGeoMap(
    { ...stateMap, lines: { ...lines, size: { ...quantitative('volume'), legend: null } } },
    viewport,
  );
  const noColor = compileGeoMap(
    { ...stateMap, lines: { ...lines, color: { ...nominal('kind'), legend: null } } },
    viewport,
  );
  expect(allLineKeys(noWidth)).toEqual([null, full.lineCategoricalLegend, null]);
  expect(allLineKeys(noColor)).toEqual([
    expect.objectContaining({ type: 'line-size', samples: full.lineSizeLegend?.samples }),
    null,
    null,
  ]);
  expect(noWidth.lineMarks.map(({ strokeWidth }) => strokeWidth)).toEqual(
    full.lineMarks.map(({ strokeWidth }) => strokeWidth),
  );
});

it('hides all line keys with the map legend switch', () => {
  const layout = compileGeoMap({ ...stateMap, legend: { show: false } }, viewport);
  expect(allLineKeys(layout)).toEqual([null, null, null]);
  expect(layout.lineMarks.map(({ key, strokeWidth }) => [key, strokeWidth])).toEqual([
    ['36|06', 10],
    ['48|36', 5.5],
    ['06|48', 1],
  ]);
});

it.each([0, 5])('omits the width key when every width value is %i', (volume) => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      lines: { ...lines, data: lineRows.map((row) => ({ ...row, volume })) },
    },
    viewport,
  );
  expect(allLineKeys(layout)).toEqual([
    null,
    expect.objectContaining({ type: 'categorical' }),
    null,
  ]);
  expect(layout.lineMarks.map(({ strokeWidth }) => strokeWidth)).toEqual(
    Array(3).fill(volume === 0 ? 1 : 10),
  );
});

it('omits the quantitative key when all color values are non-finite', () => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      lines: {
        ...lines,
        color: quantitativeLineColor,
        data: lineRows.map((row, i) => ({ ...row, rate: [null, 'unknown', Infinity][i] })),
      },
    },
    viewport,
  );
  expect(allLineKeys(layout)).toEqual([expect.objectContaining({ type: 'line-size' }), null, null]);
  expect(layout.lineMarks.map(({ stroke }) => stroke)).toEqual(
    Array(3).fill(layout.theme.colors.mapNoDataFill ?? layout.theme.colors.neutral[100]),
  );
});

it('keeps keys for the scales even when all routes are unplaced', () => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      lines: { ...lines, data: lineRows.map((row) => ({ ...row, from: 'Unknown' })) },
    },
    viewport,
  );
  expect(layout.lineMarks).toEqual([]);
  expect(layout.warnings.find(({ code }) => code === 'UNPLACED_LINES')?.context).toEqual({
    count: 3,
    keys: ['Unknown|48', 'Unknown|36', 'Unknown|06'],
  });
  expect(layout.lineCategoricalLegend?.entries).toEqual([
    { label: 'Domestic', color: '#165582', shape: 'line' },
    { label: 'International', color: '#903c69', shape: 'line' },
  ]);
  expect(
    layout.lineSizeLegend?.samples.map(({ label, strokeWidth }) => [label, strokeWidth]),
  ).toEqual([
    ['0', 1],
    ['50', 5.5],
    ['100', 10],
  ]);
});

it('drops the line color band when it would leave too little map height', () => {
  const spec = { ...stateMap, lines: { ...lines, size: undefined } };
  const options = { ...viewport, height: 76 };
  const diagnostics: string[] = [];
  const layout = compileGeoMap(spec, {
    ...options,
    onDiagnostic: ({ code }) => diagnostics.push(code),
  });
  expect(allLineKeys(layout)).toEqual([null, null, null]);
  expect(diagnostics).toContain('MAP_LEGEND_DROPPED');
  expect(layout.area).toEqual(compileGeoMap({ ...spec, lines: undefined, points }, options).area);
});

it('leaves line keys empty for an empty map frame', () => {
  expect(allLineKeys(compileGeoMap(stateMap, { width: 12, height: 12 }))).toEqual([
    null,
    null,
    null,
  ]);
});

it('compiles unchanged line color keys at different playback periods', () => {
  const spec: GeoMapSpec = {
    ...stateMap,
    legend: { position: 'bottom' },
    data: [
      { id: '06', year: 2020, value: 3 },
      { id: '06', year: 2021, value: 7 },
    ],
    encoding: { key: nominal('id'), color: quantitative('value'), time: quantitative('year') },
    lines: { ...lines, size: undefined },
  };
  const early = compileGeoMap(spec, { ...viewport, playbackT: 0 });
  const late = compileGeoMap(spec, { ...viewport, playbackT: 1 });
  expect(early.lineCategoricalLegend?.entries).toEqual([
    { label: 'Domestic', color: '#165582', shape: 'line' },
    { label: 'International', color: '#903c69', shape: 'line' },
  ]);
  expect(late.lineCategoricalLegend).toEqual(early.lineCategoricalLegend);
  expect(late.lineMarks).toEqual(early.lineMarks);
});

it('keeps both overlay keys beneath the feature band legend', () => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      data: [
        { id: '06', value: 51 },
        { id: '48', value: 23 },
      ],
      encoding: { key: nominal('id'), color: quantitative('value') },
      points,
      legend: { position: 'top-left' },
    },
    viewport,
  );
  const feature = layout.continuousLegend!;
  const point = layout.pointCategoricalLegend!;
  const line = layout.lineCategoricalLegend!;
  expect(bottom(feature.bounds)).toBeLessThanOrEqual(layout.area.y);
  expect(point.bounds.y).toBeGreaterThan(layout.area.y);
  expect(line.bounds.y).toBeGreaterThanOrEqual(bottom(point.bounds) + 16);
});

it('rejects line ranges that are not arrays at their authored paths', () => {
  const { lines: inlineLines, ...map } = inlineMap(10);
  const spec = {
    ...map,
    lines: {
      ...inlineLines,
      size: { ...lines.size, scale: { range: { wrong: 'shape' } } },
      color: { ...nominal('kind'), scale: { range: '#165582' } },
    },
  };
  expect(mapCompileErrors(spec, viewport)).toEqual([
    'Expected array at /lines/size/scale/range, got an object',
    'Expected array at /lines/color/scale/range, got "#165582"',
  ]);
});

it('rejects line legend titles that are not text', () => {
  const spec = {
    ...stateMap,
    lines: {
      ...lines,
      size: { ...quantitative('volume'), title: { value: 'Trips' } },
      color: { ...nominal('kind'), title: 42 },
    },
  };
  expect(mapCompileErrors(spec, viewport)).toEqual([
    'Expected string at /lines/size/title, got an object',
    'Expected string at /lines/color/title, got 42',
  ]);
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

it('rejects line formats that are not strings', () => {
  const { lines: routes, ...map } = inlineMap(10);
  const spec = {
    ...map,
    lines: {
      ...routes,
      size: { ...quantitative('volume'), format: 42 },
      color: { ...quantitative('rate'), format: { toString: null } },
    },
  };
  expect(mapCompileErrors(spec, viewport)).toEqual([
    'Expected string at /lines/size/format, got 42',
    'Expected string at /lines/color/format, got an object',
  ]);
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

it('rejects a threshold domain that is not an array', () => {
  const spec = {
    ...stateMap,
    lines: {
      ...lines,
      color: {
        ...quantitative('rate'),
        scale: { type: 'threshold', domain: '20', range: ['#165582', '#903c69'] },
      },
    },
  };
  expect(mapCompileErrors(spec, viewport)).toEqual([
    'Expected array at /lines/color/scale/domain, got "20"',
  ]);
});

it('rejects a line color scale bin count, which map scales do not have', () => {
  const spec = {
    ...stateMap,
    lines: {
      ...lines,
      color: { ...quantitativeLineColor, scale: { ...quantitativeLineColor.scale, bins: 2 } },
    },
  };
  expect(mapCompileErrors(spec, viewport)).toEqual([
    '/lines/color/scale/bins: Unknown field "bins" at /lines/color/scale',
  ]);
});

it('keys the default width and paints when authored ranges contain empty slots', () => {
  const sizeRange: unknown[] = Array(2);
  sizeRange[1] = 8;
  const colorRange: unknown[] = Array(2);
  colorRange[1] = '#903c69';
  const layout = compileGeoMap(
    {
      ...stateMap,
      lines: {
        ...lines,
        size: { ...lines.size, scale: { range: sizeRange } },
        color: { ...nominal('kind'), scale: { range: colorRange } },
      },
    },
    viewport,
  );
  const [a, b] = layout.theme.colors.categorical;
  expect(
    layout.lineSizeLegend?.samples.map(({ value, strokeWidth }) => [value, strokeWidth]),
  ).toEqual([
    [0, 1],
    [50, 5.5],
    [100, 10],
  ]);
  expect(layout.lineCategoricalLegend?.entries).toEqual([
    { label: 'Domestic', color: a, shape: 'line' },
    { label: 'International', color: b, shape: 'line' },
  ]);
  expect(layout.lineMarks.map(({ stroke }) => stroke)).toEqual([b, a, a]);
});

it('formats a fractional side-column breakpoint as a percentage', () => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      legend: { position: 'right' },
      lines: {
        ...lines,
        size: undefined,
        data: lineRows.map((row) => ({ ...row, rate: row.rate / 100 })),
        color: {
          ...quantitative('rate'),
          format: 'percent',
          scale: { type: 'threshold', domain: [0.25] },
        },
      },
    },
    viewport,
  );
  expect(
    layout.lineContinuousLegend?.textRows
      ?.filter(({ role }) => role === 'context')
      .map(({ text }) => text),
  ).toEqual(['< 25%', '≥ 25%']);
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

const overlaySweep = [330, 360, 680].flatMap((width) =>
  [12, 14].map((axisTick) => ({ width, axisTick })),
);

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

it.each(
  overlaySweep,
)('places the Washington–Florida width key at $width px with $axisTick px text', ({
  width,
  axisTick,
}) => {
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
  if (width === 360 && axisTick === 14) {
    // The taller key reaches Maine in the only corner clear at 12px.
    const key = layout.lineSizeLegend!;
    expect(key.position).toBe('right');
    expect(key.bounds.x).toBe(right(layout.area) + 16);
    expect(right(key.bounds)).toBe(right(withoutKey.area));
    return;
  }
  expect(layout.area).toEqual(withoutKey.area);
  expect(layout.lineSizeLegend?.position).toBe('bottom-right');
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

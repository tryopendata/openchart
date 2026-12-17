/**
 * Map key layout: side and bottom key stacks, fallbacks when a side key cannot fit,
 * measured size keys and the complete bounds of point captions and gutters.
 */
import { contrastRatio, estimateTextWidth, type Rect } from '@opendata-ai/openchart-core';
import { interpolateRgb } from 'd3-interpolate';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import {
  continuousKeyInk,
  DEFAULT_OPTIONS,
  expectDisjoint,
  expectInside,
  KEY_LAYOUT_SWEEP,
  MINI_TOPO,
  measureMonospace,
  overlapArea,
  sweepOptions,
} from './compile-geo-map.test-support';

describe('map side legend composition', () => {
  const spec = {
    type: 'map',
    geo: { features: MINI_TOPO, projection: 'mercator' },
    data: [
      { fips: '06', value: 0 },
      { fips: '48', value: 20 },
    ],
    encoding: {
      key: { field: 'fips', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
  };
  // The low and high ends of the ColorBrewer RdBu and BrBG ramps.
  it.each([
    ['redBlue', '#b2182b', '#2166ac'],
    ['brownTeal', '#8c510a', '#01665e'],
  ])('accepts a quantitative diverging map palette %s', (scheme, low, high) => {
    const layout = compileGeoMap(
      {
        ...spec,
        encoding: { ...spec.encoding, color: { ...spec.encoding.color, scale: { scheme } } },
      },
      DEFAULT_OPTIONS,
    );
    const bins = layout.continuousLegend!.bins.map((bin) => bin.color);
    expect([bins[0], bins[bins.length - 1]]).toEqual([low, high]);
    expect(layout.features.map((f) => [f.id, f.fill])).toEqual([
      ['06', low],
      ['48', high],
      ['36', layout.continuousLegend!.noData!.fill],
    ]);
  });
  it('rejects a categorical palette for quantitative map color', () => {
    expect(() =>
      compileGeoMap(
        {
          ...spec,
          encoding: {
            ...spec.encoding,
            color: { ...spec.encoding.color, scale: { scheme: 'categorical' } },
          },
        },
        DEFAULT_OPTIONS,
      ),
    ).toThrow(
      'Invalid spec:\n/encoding/color/scale/scheme: Spec error: encoding.color.scale.scheme "categorical" is not a supported map palette',
    );
  });
  it.each(['right', 'bottom-right'])('honors an authored %s key outside geography', (position) => {
    const layout = compileGeoMap({ ...spec, legend: { position } }, { width: 1024, height: 400 });
    const key = layout.continuousLegend!;
    expect(key.position).toBe(position);
    expect(key.bounds.x).toBeGreaterThanOrEqual(layout.area.x + layout.area.width);
    expect(key.bounds.y).toBeGreaterThanOrEqual(layout.area.y);
    expect(key.bounds.y + key.bounds.height).toBeLessThanOrEqual(
      layout.area.y + layout.area.height,
    );
    expect(layout.features.find((f) => f.id === '06')?.noData).not.toBe(true);
    expect(layout.features.find((f) => f.id === '36')?.noData).toBe(true);
  });
  // The hatch must stand out from the class a missing value would most likely be mistaken
  // for: the lowest class of a sequential ramp and the neutral middle class of a diverging one.
  const light = 'rgba(0,0,0,0.14)';
  const dark = 'rgba(255,255,255,0.18)';
  it.each([
    { scheme: 'blue', darkMode: false, classes: 4, compared: 0, interior: light },
    { scheme: 'blue', darkMode: true, classes: 4, compared: 0, interior: dark },
    { scheme: 'redBlue', darkMode: false, classes: 5, compared: 2, interior: light },
    { scheme: 'redBlue', darkMode: true, classes: 5, compared: 2, interior: dark },
  ])('keeps the explicit G8 hatch candidate distinct from $scheme class $compared (dark=$darkMode)', ({
    scheme,
    darkMode,
    classes,
    compared,
    interior,
  }) => {
    const layout = compileGeoMap(
      {
        ...spec,
        theme: {
          colors: {
            mapNoDataFill: { light: '#f5f5f5', dark: '#252525' },
            mapNoDataHatch: { light: '#707070', dark: '#aaaaaa' },
            mapInteriorBorder: { light, dark },
          },
        },
        encoding: {
          ...spec.encoding,
          color: { ...spec.encoding.color, scale: { scheme, domain: [-20, 20] } },
        },
      },
      { ...DEFAULT_OPTIONS, darkMode },
    );
    const pattern = layout.features.find((feature) => feature.noData)!.pattern!;
    // The renderer paints hatch strokes at 0.55 opacity over the authored base.
    const visibleHatch = interpolateRgb(pattern.base, pattern.line)(0.55);
    const bins = layout.continuousLegend!.bins;
    expect(bins).toHaveLength(classes);
    expect(contrastRatio(visibleHatch, bins[compared].color)).toBeGreaterThanOrEqual(1.5);
    expect(layout.borders.interiorStroke).toBe(interior);
  });
  it('keys a threshold boundary by the same inclusive interval as its fill', () => {
    const layout = compileGeoMap(
      {
        ...spec,
        encoding: {
          ...spec.encoding,
          color: {
            ...spec.encoding.color,
            scale: {
              type: 'threshold',
              domain: [-10, 0, 10],
              range: ['#123456', '#345678', '#56789a', '#789abc'],
            },
          },
        },
      },
      DEFAULT_OPTIONS,
    );
    const zero = layout.features.find((feature) => feature.id === '06')!;
    expect(zero.binIndex).toBe(2);
    expect(zero.fill).toBe(layout.continuousLegend!.bins[2].color);
    expect(layout.tooltipDescriptors.get('06')!.fields).toContainEqual({
      label: 'Color range',
      value: '0 inclusive to 10 exclusive',
      role: 'value',
      source: { field: 'value', channel: 'color' },
    });
    expect(layout.a11y.altText).toContain('0 inclusive to 10 exclusive');
  });
  it.each(['right', 'bottom-right'])('budgets three independent keys at %s', (position) => {
    const layout = compileGeoMap(
      {
        ...spec,
        legend: { position },
        points: {
          data: [
            { lon: -100, lat: 31, group: 'Small metro', size: 1 },
            { lon: -95, lat: 30, group: 'Large metro', size: 100 },
          ],
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          color: { field: 'group', type: 'nominal' },
          size: { field: 'size', type: 'quantitative' },
        },
      },
      { width: 1024, height: 600 },
    );
    const keys = [
      layout.continuousLegend!,
      layout.pointCategoricalLegend!,
      layout.pointSizeLegend!,
    ];
    const bottom = ({ bounds }: (typeof keys)[number]) => bounds.y + bounds.height;
    for (const key of keys) {
      expect(key.position).toBe(position);
      expect(key.bounds.x).toBeGreaterThanOrEqual(layout.area.x + layout.area.width);
      expect(bottom(key)).toBeLessThanOrEqual(layout.area.y + layout.area.height);
    }
    // The region key, then the point color key, then the size key, each below the last.
    expect(keys[1].bounds.y).toBeGreaterThanOrEqual(bottom(keys[0]));
    expect(keys[2].bounds.y).toBeGreaterThanOrEqual(bottom(keys[1]));
  });
  it('keeps projection and coverage identical when only side alignment changes', () => {
    const right = compileGeoMap(
      { ...spec, legend: { position: 'right' } },
      { width: 1024, height: 400 },
    );
    const bottom = compileGeoMap(
      { ...spec, legend: { position: 'bottom-right' } },
      { width: 1024, height: 400 },
    );
    expect(bottom.area).toEqual(right.area);
    expect(bottom.features.map((feature) => [feature.id, feature.path])).toEqual(
      right.features.map((feature) => [feature.id, feature.path]),
    );
    expect(bottom.height).toBe(right.height);
    expect(bottom.continuousLegend!.bounds.y).toBeGreaterThan(right.continuousLegend!.bounds.y);
  });
  it.each([
    'nominal',
    'quantitative',
  ])('places a top point %s key in its already reserved band without refitting geography', (type) => {
    const map = {
      ...spec,
      points: {
        data: [
          { lon: -100, lat: 31, group: type === 'nominal' ? 'Metros' : 10 },
          { lon: -95, lat: 30, group: type === 'nominal' ? 'Coastal cities' : 20 },
        ],
        longitude: { field: 'lon', type: 'quantitative' },
        latitude: { field: 'lat', type: 'quantitative' },
        color: { field: 'group', type },
      },
    };
    const top = compileGeoMap({ ...map, legend: { position: 'top' } }, DEFAULT_OPTIONS);
    const bottom = compileGeoMap({ ...map, legend: { position: 'bottom' } }, DEFAULT_OPTIONS);
    const key = top.pointCategoricalLegend ?? top.pointContinuousLegend!;
    expect(key.position).toBe('top');
    expect(key.bounds.y + key.bounds.height + 8).toBeLessThanOrEqual(top.area.y);
    expect(top.mapSize).toEqual(bottom.mapSize);
    expect(top.features.map((feature) => feature.path)).toEqual(
      bottom.features.map((feature) => feature.path),
    );
    expect(top.pointMarks.map((point) => [point.cx, point.cy, point.r])).toEqual(
      bottom.pointMarks.map((point) => [point.cx, point.cy, point.r]),
    );
  });
  it('keeps independent bottom color keys inside the reserved band', () => {
    const layout = compileGeoMap(
      {
        ...spec,
        legend: { position: 'bottom' },
        points: {
          data: [
            { lon: -100, lat: 31, value: 10 },
            { lon: -95, lat: 30, value: 20 },
          ],
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );
    expect(layout.pointContinuousLegend!.bounds.y).toBeGreaterThanOrEqual(
      layout.continuousLegend!.bounds.y + layout.continuousLegend!.bounds.height,
    );
    expect(
      layout.pointContinuousLegend!.bounds.y + layout.pointContinuousLegend!.bounds.height,
    ).toBeLessThanOrEqual(layout.chrome.bottomAnchorY!);
  });
  it('reserves every wrapped point category row above a narrow map', () => {
    const layout = compileGeoMap(
      {
        ...spec,
        legend: { position: 'top' },
        points: {
          data: Array.from({ length: 8 }, (_, index) => ({
            lon: -100,
            lat: 31,
            category: `Long category ${index}`,
          })),
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          color: { field: 'category', type: 'nominal' },
        },
      },
      { width: 390, height: 600 },
    );
    const key = layout.pointCategoricalLegend!;
    expect(key.entryPositions).toHaveLength(8);
    expect(new Set(key.entryPositions!.map((position) => position.row)).size).toBeGreaterThan(1);
    expect(
      key.entryPositions!.every(
        (position) =>
          position.y >= key.bounds.y &&
          position.y + key.swatchSize <= key.bounds.y + key.bounds.height,
      ),
    ).toBe(true);
    expect(key.bounds.y + key.bounds.height + 8).toBeLessThanOrEqual(layout.area.y);
  });
  it.each([24, 32])('contains the entire side No data key at %dpx type', (fontSize) => {
    const measureText = (text: string, size: number, weight?: number) => ({
      width: estimateTextWidth(text, size, weight),
      height: size,
    });
    const layout = compileGeoMap(
      { ...spec, legend: { position: 'right' }, theme: { fonts: { sizes: { small: fontSize } } } },
      { width: 1024, height: 400, measureText },
    );
    const key = layout.continuousLegend!;
    expect(key.position).toBe('right');
    expect(key.noData).toBeDefined();
    const right =
      key.noData!.labelX +
      measureText(key.noData!.label, key.labelStyle.fontSize, key.labelStyle.fontWeight).width;
    expect(right).toBeLessThanOrEqual(key.bounds.x + key.bounds.width);
    expect(right).toBeLessThanOrEqual(layout.width - layout.area.x);
  });
  it('budgets host-measured No data width before projection and falls back when the complete side key cannot fit', () => {
    const diagnostics: Array<{ code: string }> = [];
    const measureText = (text: string, size: number, weight?: number) => ({
      width: text === 'No data' ? 700 : estimateTextWidth(text, size, weight),
      height: size,
    });
    const input = { ...spec, theme: { fonts: { sizes: { small: 32 } } } };
    const options = { width: 1024, height: 400, measureText };
    const side = compileGeoMap(
      { ...input, legend: { position: 'bottom-right' } },
      { ...options, onDiagnostic: (diagnostic) => diagnostics.push(diagnostic) },
    );
    const top = compileGeoMap({ ...input, legend: { position: 'top' } }, options);
    expect(side.continuousLegend!.position).toBe('top');
    expect(diagnostics).toContainEqual(
      expect.objectContaining({ code: 'MAP_SIDE_LEGEND_FALLBACK' }),
    );
    expect(side.area).toEqual(top.area);
    expect(side.features.map((feature) => feature.path)).toEqual(
      top.features.map((feature) => feature.path),
    );
  });
  it('does not reserve a hidden side key or shrink text when measured names are too wide', () => {
    const hidden = compileGeoMap(
      { ...spec, legend: { position: 'right', show: false } },
      DEFAULT_OPTIONS,
    );
    const absent = compileGeoMap({ ...spec, legend: { show: false } }, DEFAULT_OPTIONS);
    expect(hidden.area).toEqual(absent.area);
    const diagnostics: Array<{ code: string }> = [];
    const long = compileGeoMap(
      {
        ...spec,
        encoding: { ...spec.encoding, color: { field: 'fips', type: 'nominal' } },
        legend: { position: 'right' },
      },
      {
        width: 1024,
        height: 400,
        measureText: () => ({ width: 800, height: 12 }),
        onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
      },
    );
    expect(long.categoricalLegend!.position).toBe('top');
    expect(long.categoricalLegend!.labelStyle.fontSize).toBe(11);
    expect(diagnostics).toContainEqual(
      expect.objectContaining({ code: 'MAP_SIDE_LEGEND_FALLBACK' }),
    );
  });
  it('diagnoses a side key fallback before fitting an infeasible narrow map', () => {
    const diagnostics: Array<{ code: string; path: string }> = [];
    const layout = compileGeoMap(
      { ...spec, legend: { position: 'right' } },
      {
        width: 240,
        height: 400,
        onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
      },
    );
    expect(layout.continuousLegend!.position).toBe('top');
    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'MAP_SIDE_LEGEND_FALLBACK', path: '/legend/position' }),
      ]),
    );
  });
});

describe('measured map size key', () => {
  const spec = {
    type: 'map' as const,
    geo: { features: MINI_TOPO, projection: 'mercator' as const },
    data: [],
    encoding: {},
    points: {
      data: [
        { lon: -100, lat: 31, value: 10 },
        { lon: -74, lat: 41, value: 100 },
      ],
      longitude: { field: 'lon', type: 'quantitative' as const },
      latitude: { field: 'lat', type: 'quantitative' as const },
      size: { field: 'value', type: 'quantitative' as const, title: 'Population', format: ',.0f' },
    },
  };
  it('uses host measurement for the complete label and title width at 200% text', () => {
    const layout = compileGeoMap(spec, {
      width: 1280,
      height: 600,
      theme: { fonts: { sizes: { small: 24 } } },
      measureText: (text, size) => ({ width: text.length * size, height: size }),
    });
    expect(layout.pointSizeLegend!.bounds.width).toBeGreaterThanOrEqual('Population'.length * 24);
  });
  it('omits an infeasible key with a truthful diagnostic', () => {
    const diagnostics: string[] = [];
    const layout = compileGeoMap(spec, {
      width: 390,
      height: 260,
      measureText: (text, size) => ({ width: text.length * size * 20, height: size }),
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic.code),
    });
    expect(layout.pointSizeLegend).toBeNull();
    expect(diagnostics).toContain('MAP_SIZE_LEGEND_UNFIT');
  });
});

const CAPTION_TITLE = 'A very long quantitative measure title';
const CAPTION_UNIT = 'A separately supplied long measurement unit';
/** Points keyed by color and size, with a long color title and a long field unit. */
const captionMap = (position: string) => ({
  type: 'map',
  geo: { features: MINI_TOPO, projection: 'mercator' },
  data: [],
  encoding: {},
  legend: { position },
  points: {
    data: [
      { lon: -100, lat: 31, value: 10 },
      { lon: -74, lat: 41, value: 100 },
    ],
    longitude: { field: 'lon', type: 'quantitative' },
    latitude: { field: 'lat', type: 'quantitative' },
    color: { field: 'value', type: 'quantitative', title: CAPTION_TITLE },
    size: { field: 'value', type: 'quantitative' },
  },
  fields: { value: { unit: CAPTION_UNIT } },
});

// A right-side key lists its classes as range entries; the other positions draw a ramp with ticks.
it.each([
  { position: 'top-left', ticks: 4, ranges: 0 },
  { position: 'right', ticks: 0, ranges: 5 },
  { position: 'top', ticks: 4, ranges: 0 },
  { position: 'bottom', ticks: 4, ranges: 0 },
] as const)('contains point continuous captions in complete key bounds ($position)', ({
  position,
  ticks,
  ranges,
}) => {
  const layout = compileGeoMap(captionMap(position), {
    width: 1280,
    height: 600,
    measureText: measureMonospace,
  });
  const key = layout.pointContinuousLegend!;
  expect(key.textRows!.map((row) => row.text).join(' ')).toContain(CAPTION_TITLE);
  expect(key.ticks).toHaveLength(ticks);
  expect(key.rangeEntries ?? []).toHaveLength(ranges);
  for (const entry of key.rangeEntries ?? []) {
    expect(entry.bounds.x).toBeGreaterThanOrEqual(key.bounds.x);
    expect(entry.bounds.x + entry.bounds.width).toBeLessThanOrEqual(
      key.bounds.x + key.bounds.width,
    );
    expect(entry.bounds.y).toBeGreaterThanOrEqual(key.bounds.y);
    expect(entry.bounds.y + entry.bounds.height).toBeLessThanOrEqual(
      key.bounds.y + key.bounds.height,
    );
  }
  for (const row of key.textRows!) {
    expect(row.x + row.text.length * row.style.fontSize * 0.6).toBeLessThanOrEqual(
      key.bounds.x + key.bounds.width,
    );
  }
  for (const tick of key.ticks) {
    const width = tick.label.length * key.labelStyle.fontSize * 0.6;
    const left =
      tick.x - (tick.anchor === 'middle' ? width / 2 : tick.anchor === 'end' ? width : 0);
    expect(left).toBeGreaterThanOrEqual(key.bounds.x);
    expect(left + width).toBeLessThanOrEqual(key.bounds.x + key.bounds.width);
  }
  // The size key never covers the color key, wherever the keys go.
  expect(overlapArea(layout.pointSizeLegend!.bounds, key.bounds)).toBe(0);
});

describe('point continuous captions across phone and desktop frames', () => {
  // How each frame wraps the caption: at 0.6em per glyph a band key wraps at the narrower of
  // the map width and 350px, so 14px text breaks the unit everywhere and the title at 330.
  const captions: Record<string, [role: string, text: string][]> = {
    '330x12': [
      ['title', CAPTION_TITLE],
      ['unit', CAPTION_UNIT],
    ],
    '330x14': [
      ['title', 'A very long quantitative measure'],
      ['title', 'title'],
      ['unit', 'A separately supplied long'],
      ['unit', 'measurement unit'],
    ],
    '360x12': [
      ['title', CAPTION_TITLE],
      ['unit', CAPTION_UNIT],
    ],
    '360x14': [
      ['title', CAPTION_TITLE],
      ['unit', 'A separately supplied long measurement'],
      ['unit', 'unit'],
    ],
    '680x12': [
      ['title', CAPTION_TITLE],
      ['unit', CAPTION_UNIT],
    ],
    '680x14': [
      ['title', CAPTION_TITLE],
      ['unit', 'A separately supplied long measurement'],
      ['unit', 'unit'],
    ],
  };
  // [10, 100] on five classes steps by 18; a side key lists each class, a ramp labels the breaks.
  const ranges = ['< 28', '28 \u2013 < 46', '46 \u2013 < 64', '64 \u2013 < 82', '\u2265 82'];
  const breaks = ['28', '46', '64', '82'];
  // Where the color key sits against the map area, and how far clear of it.
  const placement = {
    'top-left': (key: Rect, area: Rect) => [key.x - area.x, key.y - area.y],
    top: (key: Rect, area: Rect) => [key.x - area.x, area.y - (key.y + key.height)],
    bottom: (key: Rect, area: Rect) => [key.x - area.x, key.y - (area.y + area.height)],
    right: (key: Rect, area: Rect) => [key.x - (area.x + area.width), key.y - area.y],
  };
  const expectedPlacement = { 'top-left': [18, 18], top: [0, 8], bottom: [0, 8], right: [16, 0] };

  it.each(
    KEY_LAYOUT_SWEEP.flatMap(({ width, fontSize }) =>
      (['top-left', 'right', 'top', 'bottom'] as const).map((authored) => ({
        width,
        fontSize,
        authored,
        // Only the desktop frame has room for the side gutter.
        placed: authored === 'right' && width < 680 ? ('top' as const) : authored,
      })),
    ),
  )('places an authored $authored key at $placed ($width px, $fontSize px text)', ({
    width,
    fontSize,
    authored,
    placed,
  }) => {
    const diagnostics: string[] = [];
    const layout = compileGeoMap(
      captionMap(authored),
      sweepOptions(width, fontSize, (diagnostic) => diagnostics.push(diagnostic.code)),
    );
    const key = layout.pointContinuousLegend!;
    const size = layout.pointSizeLegend!;
    const side = placed === 'right';
    expect(key.position).toBe(placed);
    expect(diagnostics).toEqual(placed === authored ? [] : ['MAP_SIDE_LEGEND_FALLBACK']);
    expect(key.textRows!.map((row) => [row.role, row.text])).toEqual([
      ...captions[`${width}x${fontSize}`],
      ...(side ? ranges.map((range) => ['context', range]) : []),
    ]);
    expect(key.textRows!.map((row) => row.style.fontSize)).toEqual(
      key.textRows!.map(() => fontSize),
    );
    expect(key.ticks.map((tick) => [tick.label, tick.anchor, tick.offsetY ?? 0])).toEqual(
      side ? [] : breaks.map((label) => [label, 'middle', 0]),
    );
    expect(key.rangeEntries?.map((entry) => entry.index)).toEqual(
      side ? [0, 1, 2, 3, 4] : undefined,
    );

    // Everything the key draws stays in its box, and no label collides with another or a swatch.
    const ink = continuousKeyInk(key);
    expect(ink.swatches).toHaveLength(5);
    expect(ink.midpoint).toEqual([]);
    expectInside([...ink.text, ...ink.swatches], key.bounds);
    expectDisjoint([...ink.text, ...ink.swatches]);

    expect(placement[placed](key.bounds, layout.area)).toEqual(expectedPlacement[placed]);
    // The key never runs past the frame's right padding, which mirrors its left one. The
    // top-left overlay is left out: it wraps its caption at the band width, not the width
    // inside its 18px insets, so at 330 px with 12 px text the unit row ends at 337.6.
    if (placed !== 'top-left')
      expect(key.bounds.x + key.bounds.width).toBeLessThanOrEqual(layout.width - layout.area.x);

    // The size key never covers the color key: it stacks below it in the side gutter, or else
    // floats in a corner of the map.
    const keyBottom = key.bounds.y + key.bounds.height;
    const gutterBelowKey = {
      x: key.bounds.x,
      y: keyBottom,
      width: layout.width - layout.area.x - key.bounds.x,
      height: layout.area.y + layout.area.height - keyBottom,
    };
    expect(overlapArea(size.bounds, key.bounds)).toBe(0);
    expect(size.position).toBe(side ? 'right' : 'bottom-right');
    expectInside([size.bounds], side ? gutterBelowKey : layout.area);
  });

  it.each(
    KEY_LAYOUT_SWEEP.filter(({ width }) => width < 680),
  )('falls back from the right gutter to the exact top key at $width px with $fontSize px text', ({
    width,
    fontSize,
  }) => {
    const ignore = () => {};
    const right = compileGeoMap(captionMap('right'), sweepOptions(width, fontSize, ignore));
    const top = compileGeoMap(captionMap('top'), sweepOptions(width, fontSize, ignore));
    expect(right.pointContinuousLegend).toEqual(top.pointContinuousLegend);
    expect(right.area).toEqual(top.area);
    expect(right.pointMarks.map((point) => [point.cx, point.cy, point.r])).toEqual(
      top.pointMarks.map((point) => [point.cx, point.cy, point.r]),
    );
  });
});

it('uses compact measured right gutters and truthful vertical range entries', () => {
  const layout = compileGeoMap(
    {
      type: 'map',
      geo: { features: MINI_TOPO, projection: 'mercator' },
      data: [
        { id: '06', v: 10 },
        { id: '48', v: 40 },
        { id: '36', v: 100 },
      ],
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: { field: 'v', type: 'quantitative', title: 'Rate', format: '.0f' },
      },
      legend: { position: 'right' },
    },
    { width: 1280, height: 500 },
  );
  const key = layout.continuousLegend!;
  expect(key.position).toBe('right');
  expect(key.bounds.width).toBeLessThan(240);
  expect(key.rangeEntries).toHaveLength(key.bins.length);
  expect(key.textRows?.some((row) => row.text.includes('<'))).toBe(true);
  expect(key.bounds.x + key.bounds.width).toBeCloseTo(1260);
  expect(layout.features).toHaveLength(3);
});
it('does not reserve a wide empty gutter for short categorical and size keys', () => {
  const layout = compileGeoMap(
    {
      type: 'map',
      geo: { features: MINI_TOPO, projection: 'mercator' },
      data: [],
      encoding: {},
      legend: { position: 'bottom-right' },
      points: {
        data: [
          { lon: -100, lat: 31, pop: 100, c: 'A' },
          { lon: -74, lat: 41, pop: 10, c: 'B' },
        ],
        longitude: { field: 'lon', type: 'quantitative' },
        latitude: { field: 'lat', type: 'quantitative' },
        color: { field: 'c', type: 'nominal' },
        size: { field: 'pop', type: 'quantitative' },
      },
    },
    { width: 1280, height: 500 },
  );
  const key = layout.pointCategoricalLegend!;
  expect(1280 - 20 - (layout.area.x + layout.area.width)).toBeLessThan(200);
  expect(key.bounds.x).toBe(layout.pointSizeLegend!.bounds.x);
  expect(layout.pointSizeLegend!.bounds.x + layout.pointSizeLegend!.bounds.width).toBeCloseTo(1260);
});

/**
 * Region color keys: continuous and categorical legends, their placement, the no-data
 * hatch and swatch, class fills, field metadata and measured key text.
 */
import type { Rect } from '@opendata-ai/openchart-core';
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
  sweepOptions,
} from './compile-geo-map.test-support';

describe('compileGeoMap', () => {
  it('includes a continuous legend for quantitative encoding', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', value: 10 },
          { fips: '48', value: 50 },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.continuousLegend).not.toBeNull();
    expect(layout.continuousLegend!.type).toBe('continuous');
    expect(layout.categoricalLegend).toBeNull();
  });

  it('classes the default legend on round breaks', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', value: 10 },
          { fips: '48', value: 50 },
          { fips: '36', value: 30 },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.continuousLegend).not.toBeNull();
    expect(layout.continuousLegend!.mode).toBe('binned');
    // A [10, 50] domain asked for 5 classes lands on a step of 10, so the
    // breaks are 20/30/40 and there are 4 classes. Round breaks win over an
    // exact class count -- that is the point of the quantize default.
    expect(layout.continuousLegend!.ticks.map((t) => t.value)).toEqual([20, 30, 40]);
    expect(layout.continuousLegend!.bins.length).toBe(4);
    // Titled, with the field name, so the numbers mean something.
    expect(layout.continuousLegend!.title).toBe('value');
  });

  it('continuous legend defaults to top position', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', value: 10 },
          { fips: '48', value: 50 },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.continuousLegend!.position).toBe('top');
  });

  it('honors position: bottom for continuous legend', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', value: 10 },
          { fips: '48', value: 50 },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
        legend: { position: 'bottom' },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.continuousLegend!.position).toBe('bottom');
  });

  it('builds categorical legend for nominal encoding', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', category: 'west' },
          { fips: '48', category: 'south' },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'category', type: 'nominal' },
        },
      },
      DEFAULT_OPTIONS,
    );

    const [west, south] = layout.theme.colors.categorical;
    expect(layout.categoricalLegend!.entries).toEqual([
      { label: 'west', color: west, shape: 'square' },
      { label: 'south', color: south, shape: 'square' },
    ]);
    // Each joined region takes its own category's swatch; the region without a row keys as No data.
    expect(layout.features.map((f) => [f.id, f.fill, f.noData === true])).toEqual([
      ['06', west, false],
      ['48', south, false],
      ['36', layout.categoricalLegend!.noData!.fill, true],
    ]);
    expect(layout.continuousLegend).toBeNull();
  });

  it('keeps the light categorical palette for region and point fills on a dark canvas', () => {
    const spec = {
      type: 'map',
      geo: { features: MINI_TOPO, projection: 'mercator' },
      data: [
        { fips: '06', category: 'west' },
        { fips: '48', category: 'south' },
      ],
      encoding: {
        key: { field: 'fips', type: 'nominal' },
        color: { field: 'category', type: 'nominal' },
      },
      points: {
        data: [
          { lon: -118, lat: 34, name: 'LA', kind: 'port' },
          { lon: -95, lat: 30, name: 'Houston', kind: 'hub' },
        ],
        longitude: { field: 'lon', type: 'quantitative' },
        latitude: { field: 'lat', type: 'quantitative' },
        key: { field: 'name', type: 'nominal' },
        color: { field: 'kind', type: 'nominal' },
      },
    };
    const light = compileGeoMap(spec, DEFAULT_OPTIONS);
    const dark = compileGeoMap(spec, { ...DEFAULT_OPTIONS, darkMode: true });
    const [first, second] = light.theme.colors.categorical;
    // The dark theme has its own categorical palette, so matching fills are not a coincidence.
    expect(dark.theme.colors.categorical.slice(0, 2)).not.toEqual([first, second]);

    const regionFills = (layout: typeof light) =>
      layout.features.filter((f) => !f.noData).map((f) => [f.id, f.fill]);
    expect(regionFills(dark)).toEqual([
      ['06', first],
      ['48', second],
    ]);
    expect(dark.categoricalLegend!.entries).toEqual(light.categoricalLegend!.entries);
    expect(dark.pointMarks.map((p) => [p.key, p.fill])).toEqual([
      ['LA', first],
      ['Houston', second],
    ]);
    expect(light.pointMarks.map((p) => [p.key, p.fill])).toEqual([
      ['LA', first],
      ['Houston', second],
    ]);
  });

  it('categorical legend defaults to top and sits above the map area', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', category: 'west' },
          { fips: '48', category: 'south' },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'category', type: 'nominal' },
        },
      },
      DEFAULT_OPTIONS,
    );

    const legend = layout.categoricalLegend!;
    expect(legend.position).toBe('top');
    // The map area shifts down to make room for a top legend; the legend row
    // must land above it, not inside it (the old bottom-anchored legend
    // overlapped the map because the two disagreed about the layout).
    expect(legend.bounds.y + legend.bounds.height).toBeLessThanOrEqual(layout.area.y);
  });

  it.each(
    [330, 360, 680].flatMap((width) => [11, 12, 14].map((axisTick) => ({ width, axisTick }))),
  )('aligns map chrome and top legend at $width px with $axisTick px ticks', ({
    width,
    axisTick,
  }) => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [{ fips: '06', category: 'west' }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'category', type: 'nominal' },
        },
        chrome: { title: 'Donor growth by state', source: 'State records' },
      },
      { width, height: 600, theme: { fonts: { sizes: { axisTick } } } },
    );
    const legend = layout.categoricalLegend!;
    expect(legend.bounds.x).toBe(layout.chrome.title!.x);
    expect(legend.bounds.x).toBe(layout.chrome.source!.x);
    expect(legend.bounds.x).toBe(layout.area.x);
    expect(legend.bounds.y + legend.bounds.height).toBeLessThanOrEqual(layout.area.y);
  });

  it('honors position: bottom for categorical legend', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', category: 'west' },
          { fips: '48', category: 'south' },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'category', type: 'nominal' },
        },
        legend: { position: 'bottom' },
      },
      DEFAULT_OPTIONS,
    );

    const legend = layout.categoricalLegend!;
    expect(legend.position).toBe('bottom');
    // Bottom legend starts at or below the map area's bottom edge.
    expect(legend.bounds.y).toBeGreaterThanOrEqual(layout.area.y + layout.area.height);
  });

  it('keys "No data" separately when a feature has no value, and not otherwise', () => {
    const withHoles = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [{ fips: '06', value: 10 }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );
    expect(withHoles.continuousLegend!.noData).toBeDefined();
    expect(withHoles.continuousLegend!.noData!.label).toBe('No data');
    // The swatch carries the same neutral the unmatched features do.
    const unmatched = withHoles.features.find((f) => f.id === '48');
    expect(withHoles.continuousLegend!.noData!.fill).toBe(unmatched!.fill);

    const complete = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', value: 10 },
          { fips: '48', value: 50 },
          { fips: '36', value: 30 },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );
    expect(complete.continuousLegend!.noData).toBeUndefined();
  });

  it('hatches no-data features (and the legend swatch), but never a zero value', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', value: 10 },
          // Zero is data, not a hole.
          { fips: '48', value: 0 },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      { ...DEFAULT_OPTIONS, theme: { colors: { mapNoDataHatch: '#c9c9c9' } } },
    );

    const zero = layout.features.find((f) => f.id === '48')!;
    expect(zero.noData).toBeUndefined();
    expect(zero.pattern).toBeUndefined();

    const hole = layout.features.find((f) => f.id === '36')!;
    expect(hole.noData).toBe(true);
    expect(hole.pattern).toEqual({
      type: 'diagonal',
      base: hole.fill,
      line: layout.theme.colors.neutral[300],
    });

    // The legend swatch keys the same hatch the features carry.
    expect(layout.continuousLegend!.noData!.pattern).toEqual(hole.pattern);
  });

  it('hatches no-data features under a categorical color encoding', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [{ fips: '06', party: 'D' }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'party', type: 'nominal' },
        },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.features.find((f) => f.id === '06')!.pattern).toBeUndefined();
    for (const id of ['48', '36']) {
      const f = layout.features.find((m) => m.id === id)!;
      expect(f.noData).toBe(true);
      expect(f.pattern?.type).toBe('diagonal');
    }

    // The hatch gets a key of its own, carrying the same pattern.
    const noData = layout.categoricalLegend!.noData!;
    expect(noData.label).toBe('No data');
    expect(noData.pattern).toEqual(layout.features.find((f) => f.id === '48')!.pattern);
  });

  it('wraps the categorical legend and puts the no-data key after the last entry', () => {
    const long = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'].map(
      (c) => `${c} region`,
    );
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        // Only one feature joins, so the map keeps a hole for the no-data key
        // while the domain supplies enough entries to overflow the row.
        data: [{ fips: '06', party: long[0] }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'party', type: 'nominal', scale: { domain: long } },
        },
      },
      { width: 300, height: 400 },
    );

    const legend = layout.categoricalLegend!;
    const positions = legend.entryPositions!;
    expect(positions).toHaveLength(legend.entries.length);
    const lastRow = positions[positions.length - 1].row;
    expect(lastRow).toBeGreaterThan(0);
    // Every row fits inside the legend box, and the box is tall enough for them.
    for (const pos of positions) {
      expect(pos.x + pos.width).toBeLessThanOrEqual(legend.bounds.x + legend.bounds.width);
    }
    const noData = legend.noData!;
    expect(noData.labelX).toBeGreaterThan(noData.x);
    expect(noData.y).toBeGreaterThanOrEqual(positions[positions.length - 1].y);
    expect(legend.bounds.height).toBeGreaterThanOrEqual(noData.y + noData.size - legend.bounds.y);
  });

  it('leaves the categorical legend without a no-data swatch when every feature joins', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', party: 'D' },
          { fips: '48', party: 'R' },
          { fips: '36', party: 'D' },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'party', type: 'nominal' },
        },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.categoricalLegend!.noData).toBeUndefined();
  });

  it('never hatches basemap-only features (no color encoding, nothing to be missing)', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [],
        encoding: { key: { field: 'id', type: 'nominal' } },
        points: {
          data: [{ lat: 34, lon: -118, name: 'LA' }],
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          key: { field: 'name', type: 'nominal' },
        },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.features.map((f) => f.id)).toEqual(['06', '48', '36']);
    for (const f of layout.features) {
      expect(f.noData).toBeUndefined();
      expect(f.pattern).toBeUndefined();
    }
  });

  it('fills features from the same class scale the legend keys', () => {
    const data = Array.from({ length: 3 }, (_, i) => ({
      fips: ['06', '48', '36'][i],
      value: [12, 47, 33][i],
    }));
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data,
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    const legendColors = layout.continuousLegend!.bins.map((b) => b.color);
    expect(layout.features.map((f) => [f.id, f.data?.value])).toEqual([
      ['06', 12],
      ['48', 47],
      ['36', 33],
    ]);
    for (const feature of layout.features) {
      expect(legendColors).toContain(feature.fill);
      // And the stamped class index points at that very swatch.
      expect(legendColors[feature.binIndex!]).toBe(feature.fill);
    }
  });
});

describe('static map key semantics and measured frame', () => {
  const header = [
    ['title', 'Rate change'],
    ['unit', 'percentage points'],
    ['context', 'Near zero: \u22122.5 to <2.5'],
  ];
  // A ramp key marks the midpoint on its bar; a right-side key lists each class as a range row.
  const rampRows = [['midpoint', '0.0'], ...header];
  const rangeRows = [
    ...header,
    ['context', '< \u22127.5'],
    ['context', '\u22127.5 \u2013 < \u22122.5'],
    ['context', '\u22122.5 \u2013 < 2.5'],
    ['context', '2.5 \u2013 < 7.5'],
    ['context', '\u2265 7.5'],
  ];
  // How far the key sits clear of the map area on its own side.
  const clearance = {
    top: (key: Rect, area: Rect) => area.y - (key.y + key.height),
    bottom: (key: Rect, area: Rect) => key.y - (area.y + area.height),
    right: (key: Rect, area: Rect) => key.x - (area.x + area.width),
  };
  /** A diverging rate-change map whose field supplies the key's name and unit. */
  const rateChangeMap = (position: string) => ({
    type: 'map',
    geo: { features: MINI_TOPO, projection: 'mercator' },
    data: [
      { id: '06', value: -10 },
      { id: '48', value: 0 },
      { id: '36', value: 10 },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: {
        field: 'value',
        type: 'quantitative',
        format: '.1f',
        scale: { scheme: 'redBlue' },
      },
    },
    fields: { value: { label: 'Rate change', unit: 'percentage points' } },
    legend: { position },
  });
  it.each([
    { position: 'top', rows: rampRows, ranges: 0 },
    { position: 'bottom', rows: rampRows, ranges: 0 },
    { position: 'right', rows: rangeRows, ranges: 5 },
  ] as const)('reserves metadata and exact neutral context before fitting ($position)', ({
    position,
    rows,
    ranges,
  }) => {
    const layout = compileGeoMap(rateChangeMap(position), {
      width: 1280,
      height: 600,
      theme: { fonts: { sizes: { small: 24 } } },
      measureText: measureMonospace,
    });
    const key = layout.continuousLegend!;
    expect(key.position).toBe(position);
    expect(key.title).toBe('Rate change');
    expect(key.bins).toHaveLength(5);
    expect(key.textRows!.map((row) => [row.role, row.text])).toEqual(rows);
    expect(key.rangeEntries ?? []).toHaveLength(ranges);
    for (const row of key.textRows!) {
      expect(row.y).toBeGreaterThanOrEqual(key.bounds.y);
      expect(row.y).toBeLessThanOrEqual(key.bounds.y + key.bounds.height);
    }
    expect(clearance[position](key.bounds, layout.area)).toBeGreaterThanOrEqual(0);
  });

  // The 14px labels stagger the -2.5 break below its row on the narrow 330 and 360 ramps.
  const staggers: Record<string, number> = {
    '330x12': 0,
    '330x14': 19,
    '360x12': 0,
    '360x14': 19,
    '680x12': 0,
    '680x14': 0,
  };
  // A top key takes the band's 8px gap above itself, so it may meet the map edge.
  const expectedClearance = { top: 0, bottom: 8, right: 16 };
  it.each(
    KEY_LAYOUT_SWEEP.flatMap(({ width, fontSize }) =>
      (['top', 'bottom', 'right'] as const).map((authored) => ({
        width,
        fontSize,
        authored,
        // Only the desktop frame has room for the side gutter.
        placed: authored === 'right' && width < 680 ? ('top' as const) : authored,
      })),
    ),
  )('reserves metadata for an authored $authored key at $placed ($width px, $fontSize px text)', ({
    width,
    fontSize,
    authored,
    placed,
  }) => {
    const diagnostics: string[] = [];
    const layout = compileGeoMap(
      rateChangeMap(authored),
      sweepOptions(width, fontSize, (diagnostic) => diagnostics.push(diagnostic.code)),
    );
    const key = layout.continuousLegend!;
    const side = placed === 'right';
    expect(key.position).toBe(placed);
    expect(diagnostics).toEqual(placed === authored ? [] : ['MAP_SIDE_LEGEND_FALLBACK']);
    expect(key.textRows!.map((row) => [row.role, row.text])).toEqual(side ? rangeRows : rampRows);
    expect(key.textRows!.map((row) => row.style.fontSize)).toEqual(
      key.textRows!.map(() => fontSize),
    );
    const stagger = staggers[`${width}x${fontSize}`];
    expect(key.ticks.map((tick) => [tick.label, tick.offsetY ?? 0])).toEqual(
      side
        ? []
        : [
            ['\u22127.5', 0],
            ['\u22122.5', stagger],
            ['2.5', 0],
            ['7.5', 0],
          ],
    );
    expect(key.bins.map((bin) => bin.color)).toEqual([
      '#b2182b',
      '#f4a582',
      '#f7f7f7',
      '#4393c3',
      '#2166ac',
    ]);
    expect(key.rangeEntries?.map((entry) => entry.index)).toEqual(
      side ? [0, 1, 2, 3, 4] : undefined,
    );

    // Every class swatch stays in the key and no label collides with another or a swatch; only
    // the ramp's midpoint label sits on its bar. A band key's box is only as wide as its bar, so
    // its text is held to the key's rows out to the frame's right padding.
    const ink = continuousKeyInk(key);
    const frameRight = layout.width - layout.area.x;
    expect(ink.swatches).toHaveLength(5);
    expect(ink.midpoint).toHaveLength(side ? 0 : 1);
    expectInside(ink.swatches, key.bounds);
    expectInside([...ink.text, ...ink.midpoint], {
      ...key.bounds,
      width: frameRight - key.bounds.x,
    });
    expectInside(ink.midpoint, key.bar);
    expectDisjoint([...ink.text, ...ink.swatches]);

    // A band key starts at the map's left edge; a side key ends at the frame's right padding.
    expect(clearance[placed](key.bounds, layout.area)).toBe(expectedClearance[placed]);
    expect(side ? key.bounds.x + key.bounds.width : key.bounds.x).toBe(
      side ? frameRight : layout.area.x,
    );
    expect(key.bounds.x + key.bounds.width).toBeLessThanOrEqual(frameRight);
  });

  it.each(
    KEY_LAYOUT_SWEEP.filter(({ width }) => width < 680),
  )('falls back from the right gutter to the exact top region key at $width px with $fontSize px text', ({
    width,
    fontSize,
  }) => {
    const ignore = () => {};
    const right = compileGeoMap(rateChangeMap('right'), sweepOptions(width, fontSize, ignore));
    const top = compileGeoMap(rateChangeMap('top'), sweepOptions(width, fontSize, ignore));
    expect(right.continuousLegend).toEqual(top.continuousLegend);
    expect(right.area).toEqual(top.area);
    expect(right.features.map((feature) => feature.path)).toEqual(
      top.features.map((feature) => feature.path),
    );
  });
  it('preserves an explicit empty title and does not invent neutral context for sequential data', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO },
        data: [
          { id: '06', value: 0 },
          { id: '48', value: 10 },
        ],
        encoding: {
          key: { field: 'id', type: 'nominal' },
          color: { field: 'value', title: '', type: 'quantitative', format: '.0%' },
        },
        fields: { value: { label: 'Ignored', unit: 'share' } },
      },
      DEFAULT_OPTIONS,
    );
    expect(layout.continuousLegend!.title).toBeUndefined();
    expect(layout.continuousLegend!.textRows?.some((row) => row.role === 'context')).toBe(false);
    expect(layout.continuousLegend!.textRows?.find((row) => row.role === 'unit')?.text).toBe(
      'share',
    );
  });
  it.each([
    '.0%',
    '$,.0f',
  ])('draws a unit line only for a supplied unit, not for format %s', (format) => {
    const compile = (colorFormat: string, unit?: string) =>
      compileGeoMap(
        {
          type: 'map',
          geo: { features: MINI_TOPO },
          data: [
            { id: '06', value: 0.1 },
            { id: '48', value: 0.6 },
          ],
          encoding: {
            key: { field: 'id', type: 'nominal' },
            color: { field: 'value', title: 'Change', type: 'quantitative', format: colorFormat },
          },
          ...(unit ? { fields: { value: { unit } } } : {}),
        },
        DEFAULT_OPTIONS,
      );
    const rows = (layout: ReturnType<typeof compile>) =>
      layout.continuousLegend!.textRows?.map((row) => [row.role, row.text]);
    const symbol = compile(format);
    expect(rows(symbol)).toEqual([['title', 'Change']]);
    expect(symbol.area).toEqual(compile('.1f').area);
    expect(rows(compile(format, 'share'))).toEqual([
      ['title', 'Change'],
      ['unit', 'share'],
    ]);
  });
  it('gives categorical keys supplied names while retaining category text', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO },
        data: [
          { id: '06', value: 'A' },
          { id: '48', value: 'B' },
        ],
        encoding: {
          key: { field: 'id', type: 'nominal' },
          color: { field: 'value', type: 'nominal' },
        },
        fields: { value: { label: 'Category name' } },
      },
      DEFAULT_OPTIONS,
    );
    expect(layout.categoricalLegend!.textRows?.[0].text).toBe('Category name');
    expect(layout.categoricalLegend!.entries.map((entry) => entry.label)).toEqual(['A', 'B']);
    expect(layout.categoricalLegend!.entryPositions![0].y).toBeGreaterThan(
      layout.categoricalLegend!.textRows![0].y,
    );
  });
});

it('reserves a no-data row only for actual unmatched or invalid observations, preserving zero', () => {
  const spec = {
    type: 'map' as const,
    geo: { features: MINI_TOPO, projection: 'mercator' as const },
    encoding: {
      key: { field: 'id', type: 'nominal' as const },
      color: { field: 'value', type: 'quantitative' as const },
    },
    data: [
      { id: '06', value: 0 },
      { id: '48', value: 10 },
      { id: '36', value: 20 },
    ],
  };
  const complete = compileGeoMap(spec, DEFAULT_OPTIONS);
  const unmatched = compileGeoMap({ ...spec, data: spec.data.slice(0, 2) }, DEFAULT_OPTIONS);
  const invalid = compileGeoMap(
    { ...spec, data: [...spec.data.slice(0, 2), { id: '36', value: null }] },
    DEFAULT_OPTIONS,
  );
  expect(complete.continuousLegend!.noData).toBeUndefined();
  expect(complete.features.find((feature) => feature.id === '06')?.noData).not.toBe(true);
  expect(unmatched.continuousLegend!.noData).toBeDefined();
  expect(invalid.continuousLegend!.noData).toBeDefined();
  expect(unmatched.continuousLegend!.bounds.height).toBeGreaterThan(
    complete.continuousLegend!.bounds.height,
  );
  expect(invalid.continuousLegend!.bounds.height).toBe(unmatched.continuousLegend!.bounds.height);
});

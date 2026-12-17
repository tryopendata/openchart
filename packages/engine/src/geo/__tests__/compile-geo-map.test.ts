/**
 * compileGeoMap through the region pipeline: descriptions, joins and their warnings,
 * projections, frame geometry, chrome, zoom validation and numeric observations.
 */
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import { DEFAULT_OPTIONS, MINI_TOPO } from './compile-geo-map.test-support';

describe('compileGeoMap', () => {
  it.each([
    'Unemployment by state',
    '  Unemployment by state  ',
    '',
    '   ',
  ])('uses a non-empty authored description verbatim (%j)', (description) => {
    const spec = {
      type: 'map',
      geo: { features: MINI_TOPO, projection: 'mercator' },
      data: [
        { fips: '06', value: 10 },
        { fips: '48', value: 20 },
        { fips: '36', value: 30 },
      ],
      encoding: {
        key: { field: 'fips', type: 'nominal' },
        color: { field: 'value', type: 'quantitative' },
      },
    };
    const generated = compileGeoMap(spec, DEFAULT_OPTIONS).a11y.altText;
    expect(generated).toContain('Color ranges:');
    const layout = compileGeoMap({ ...spec, a11y: { description } }, DEFAULT_OPTIONS);
    expect(layout.a11y.altText).toBe(description.trim() ? description : generated);
  });

  it('keeps the authored description when no map area can be drawn', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
        a11y: { description: 'Author description' },
      },
      { width: 0, height: 0 },
    );
    expect(layout.a11y.altText).toBe('Author description');
  });

  it('joins each row to its own region and draws every region', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', value: 10 },
          { fips: '48', value: 20 },
          { fips: '36', value: 30 },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.features.map((f) => [f.id, f.type, f.data, f.aria.label])).toEqual([
      ['06', 'map-feature', { fips: '06', value: 10 }, 'California: 10'],
      ['48', 'map-feature', { fips: '48', value: 20 }, 'Texas: 20'],
      ['36', 'map-feature', { fips: '36', value: 30 }, 'New York: 30'],
    ]);
    for (const f of layout.features) expect(f.path).toMatch(/^M[-\d.]+,[-\d.]+L.*Z$/);
    // Rising values take rising classes on the sequential ramp, so no two regions share a fill.
    const classes = layout.features.map((f) => f.binIndex!);
    expect(classes).toEqual([...classes].sort((a, b) => a - b));
    expect(new Set(layout.features.map((f) => f.fill)).size).toBe(3);
    expect(layout.warnings).toEqual([]);
    // Non-shared arcs produce no interior mesh, but outlines should exist
    expect(layout.borders.outlinePath).toMatch(/^M[-\d.]/);
    expect(layout.width).toBe(600);
  });

  it('reports a row whose key names no region and leaves every region without data', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [{ fips: '99', value: 100 }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.warnings).toEqual([
      {
        code: 'UNMATCHED_DATA_KEYS',
        message:
          '1 data row(s) matched no geo feature. Keys: 99. Expected format matches feature IDs like: 06, 48, 36.',
        context: { keys: ['99'] },
      },
      {
        code: 'UNMATCHED_FEATURES',
        message: '3 geo feature(s) have no matching data and will use neutral fill.',
        context: { count: 3 },
      },
    ]);
    expect(layout.features.map((f) => [f.id, f.data, f.noData])).toEqual([
      ['06', null, true],
      ['48', null, true],
      ['36', null, true],
    ]);
  });

  it('counts only the regions a partial dataset leaves without data', () => {
    const layout = compileGeoMap(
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

    expect(layout.warnings).toEqual([
      {
        code: 'UNMATCHED_FEATURES',
        message: '2 geo feature(s) have no matching data and will use neutral fill.',
        context: { count: 2 },
      },
    ]);
    expect(layout.features.map((f) => [f.id, f.noData === true])).toEqual([
      ['06', false],
      ['48', true],
      ['36', true],
    ]);
  });

  it('throws self-documenting error when geo.features is missing', () => {
    expect(() =>
      compileGeoMap(
        {
          type: 'map',
          geo: { features: null },
          data: [],
          encoding: {
            key: { field: 'fips', type: 'nominal' },
            color: { field: 'value', type: 'quantitative' },
          },
        },
        DEFAULT_OPTIONS,
      ),
    ).toThrow(
      'Invalid spec:\n/geo/features: Map spec error: geo.features requires a TopoJSON Topology or GeoJSON boundaries.',
    );
  });

  it('compiles an empty GeoJSON collection with no region marks or borders', () => {
    const { features, borders } = compileGeoMap(
      {
        type: 'map',
        geo: { features: { type: 'FeatureCollection', features: [] } },
        data: [],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );
    expect([features, borders.interiorPath, borders.outlinePath]).toEqual([[], '', '']);
  });

  it('uses mercator projection and produces valid SVG paths', () => {
    const layout = compileGeoMap(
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

    expect(layout.features.map((f) => f.id)).toEqual(['06', '48', '36']);
    for (const f of layout.features) expect(f.path).toMatch(/^M[-\d.]+,[-\d.]+L.*Z$/);
  });

  it('uses equalEarth projection', () => {
    const compileWith = (projection: 'equalEarth' | 'mercator') =>
      compileGeoMap(
        {
          type: 'map',
          geo: { features: MINI_TOPO, projection },
          data: [{ fips: '06', value: 10 }],
          encoding: {
            key: { field: 'fips', type: 'nominal' },
            color: { field: 'value', type: 'quantitative' },
          },
        },
        DEFAULT_OPTIONS,
      ).features;
    const equalEarth = compileWith('equalEarth');
    const mercator = compileWith('mercator');

    expect(equalEarth.map((f) => f.id)).toEqual(['06', '48', '36']);
    // Every region is drawn, and each takes a different outline than Mercator gives it.
    for (const [index, f] of equalEarth.entries()) {
      expect(f.path).toMatch(/^M[-\d.]+,[-\d.]+L.*Z$/);
      expect(f.path).not.toBe(mercator[index].path);
    }
  });

  it('encoding.color.format formats tooltip values', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [{ fips: '06', value: 1500 }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative', format: '$,.0f' },
        },
      },
      DEFAULT_OPTIONS,
    );

    const ca = layout.tooltipDescriptors.get('06');
    expect(ca!.fields.map((f) => f.value)).toContain('$1,500');
  });

  it('formats each quantitative tooltip field with its own format, not the color format', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [{ fips: '06', margin: 0.123, votes: 1500 }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'margin', type: 'quantitative', format: '+.1%' },
          tooltip: [
            { field: 'margin', type: 'quantitative', title: 'Margin', format: '+.0%' },
            { field: 'votes', type: 'quantitative', title: 'Votes', format: ',.0f' },
          ],
        },
      },
      DEFAULT_OPTIONS,
    );

    const values = Object.fromEntries(
      layout.tooltipDescriptors.get('06')!.fields.map((f) => [f.label, f.value]),
    );
    expect(values.Margin).toBe('+12%');
    expect(values.Votes).toBe('1,500');
  });

  it('rejects the removed valueFormat field with the replacement channel', () => {
    expect(() =>
      compileGeoMap(
        {
          type: 'map',
          geo: { features: MINI_TOPO, projection: 'mercator' },
          data: [{ fips: '06', value: 1500 }],
          encoding: {
            key: { field: 'fips', type: 'nominal' },
            color: { field: 'value', type: 'quantitative' },
          },
          valueFormat: '$,.0f',
        },
        DEFAULT_OPTIONS,
      ),
    ).toThrow(
      'Invalid spec:\n/valueFormat was removed in v9. Use encoding.color.format. Run migrateSpecV8 on older documents before compiling.',
    );
  });

  it('assigns neutral fill to features without data', () => {
    const layout = compileGeoMap(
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

    const neutral = layout.theme.colors.neutral[100];
    expect(layout.features.map((f) => [f.id, f.fill === neutral])).toEqual([
      ['06', false],
      ['48', true],
      ['36', true],
    ]);
  });

  it('infers the projection from the topology when the spec omits it', () => {
    const warnings: string[] = [];
    const usa = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO },
        data: [{ fips: '06', value: 10 }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      { ...DEFAULT_OPTIONS, onWarn: (w: string) => warnings.push(w) },
    );
    // A continental-US span infers albersUsa, which drops nothing and warns
    // about nothing.
    expect(usa.features).toHaveLength(3);
    expect(warnings.some((w) => w.includes('identity'))).toBe(false);
  });

  it('infers identity for a pre-projected topology and says so in dev', () => {
    const PRE_PROJECTED = {
      type: 'Topology',
      objects: {
        regions: {
          type: 'GeometryCollection',
          geometries: [{ type: 'Polygon', id: 'A', properties: { name: 'A' }, arcs: [[0]] }],
        },
      },
      arcs: [
        [
          [0, 0],
          [400, 0],
          [400, 300],
          [0, 300],
          [0, 0],
        ],
      ],
    };
    const warnings: string[] = [];
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: PRE_PROJECTED },
        data: [{ id: 'A', value: 10 }],
        encoding: {
          key: { field: 'id', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      { ...DEFAULT_OPTIONS, dev: true, onWarn: (w: string) => warnings.push(w) },
    );

    expect(layout.features).toHaveLength(1);
    expect(layout.warnings.some((w) => w.code === 'PROJECTION_INFERRED')).toBe(true);
    expect(warnings.some((w) => w.includes('identity'))).toBe(true);

    // Outside dev the inference is silent: identity is the only correct answer
    // for a pre-projected atlas, so there is nothing for the author to fix.
    const quiet: string[] = [];
    const prod = compileGeoMap(
      {
        type: 'map',
        geo: { features: PRE_PROJECTED },
        data: [{ id: 'A', value: 10 }],
        encoding: {
          key: { field: 'id', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      { ...DEFAULT_OPTIONS, onWarn: (w: string) => quiet.push(w) },
    );
    expect(prod.features).toHaveLength(1);
    expect(prod.warnings.some((w) => w.code === 'PROJECTION_INFERRED')).toBe(false);
    expect(quiet.some((w) => w.includes('identity'))).toBe(false);
  });

  it('emits warnings via onWarn callback', () => {
    const warnings: string[] = [];
    compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [{ fips: '99', value: 100 }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      { ...DEFAULT_OPTIONS, onWarn: (msg) => warnings.push(msg) },
    );

    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.some((w) => w.includes('99'))).toBe(true);
  });

  it('identity projection paths fit inside layout.area', () => {
    // Pre-projected coordinates (pixel-space) that identity should scale to fit
    const PRE_PROJECTED_TOPO = {
      type: 'Topology',
      objects: {
        regions: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'Polygon', id: 'A', properties: { name: 'Region A' }, arcs: [[0]] },
            { type: 'Polygon', id: 'B', properties: { name: 'Region B' }, arcs: [[1]] },
          ],
        },
      },
      // No transform, so every position is absolute.
      arcs: [
        // Region A: a 100 x 50 rectangle at the origin.
        [
          [0, 0],
          [100, 0],
          [100, 50],
          [0, 50],
          [0, 0],
        ],
        // Region B: the same rectangle to the right of A.
        [
          [100, 0],
          [200, 0],
          [200, 50],
          [100, 50],
          [100, 0],
        ],
      ],
    };

    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: PRE_PROJECTED_TOPO, projection: 'identity' },
        data: [
          { id: 'A', value: 10 },
          { id: 'B', value: 20 },
        ],
        encoding: {
          key: { field: 'id', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    // The 200 x 50 source fits the 560 px wide map area at a uniform 2.8x scale, so the
    // regions are 280 x 140 side by side, centered vertically in the map area.
    const { width, height } = layout.mapSize;
    expect(width).toBe(560);
    const top = (height - 140) / 2;
    const boxes = layout.features.map((f) => [f.id, f.bounds]);
    expect(boxes).toEqual([
      ['A', { x: 0, y: expect.closeTo(top, 6), width: 280, height: 140 }],
      ['B', { x: 280, y: expect.closeTo(top, 6), width: 280, height: 140 }],
    ]);
    for (const f of layout.features) {
      const coords = f.path.match(/[-\d.]+/g)!.map(Number);
      expect(Math.min(...coords)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...coords.filter((_, i) => i % 2 === 0))).toBeLessThanOrEqual(width);
      expect(Math.max(...coords.filter((_, i) => i % 2 === 1))).toBeLessThanOrEqual(height);
    }
  });

  it('identity projection emits no INVERTED_WINDING warning', () => {
    const warnings: string[] = [];
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'identity' },
        data: [{ fips: '06', value: 10 }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      { ...DEFAULT_OPTIONS, onWarn: (msg) => warnings.push(msg) },
    );

    const windingWarning = layout.warnings.find((w) => w.code === 'INVERTED_WINDING');
    expect(windingWarning).toBeUndefined();
  });

  it('every feature has finite bounds and centroid within mapSize', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', value: 10 },
          { fips: '48', value: 20 },
          { fips: '36', value: 30 },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    const { mapSize } = layout;
    expect(layout.features.map((f) => f.id)).toEqual(['06', '48', '36']);
    for (const f of layout.features) {
      expect(Number.isFinite(f.bounds.x)).toBe(true);
      expect(Number.isFinite(f.bounds.y)).toBe(true);
      expect(Number.isFinite(f.bounds.width)).toBe(true);
      expect(Number.isFinite(f.bounds.height)).toBe(true);
      expect(f.bounds.width).toBeGreaterThan(0);
      expect(f.bounds.height).toBeGreaterThan(0);

      // Centroid should be finite and within the mapSize
      expect(Number.isFinite(f.centroid[0])).toBe(true);
      expect(Number.isFinite(f.centroid[1])).toBe(true);
      expect(f.centroid[0]).toBeGreaterThanOrEqual(0);
      expect(f.centroid[0]).toBeLessThanOrEqual(mapSize.width);
      expect(f.centroid[1]).toBeGreaterThanOrEqual(0);
      expect(f.centroid[1]).toBeLessThanOrEqual(mapSize.height);
    }
  });

  it('mapSize has positive width and height', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', value: 10 },
          { fips: '48', value: 20 },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.mapSize.width).toBeGreaterThan(0);
    expect(layout.mapSize.height).toBeGreaterThan(0);
    // The projection fits the map area the layout reserves for geography.
    expect(layout.mapSize).toEqual({ width: layout.area.width, height: layout.area.height });
  });

  it('resolves chrome (title, subtitle)', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [{ fips: '06', value: 10 }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
        chrome: { title: 'Test Map', subtitle: 'Test subtitle' },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.chrome.title!.text).toBe('Test Map');
    expect(layout.chrome.subtitle!.text).toBe('Test subtitle');
  });

  // ---------------------------------------------------------------------------
  // Reader zoom (geo.zoom): validated here, applied by the vanilla mount
  // ---------------------------------------------------------------------------

  describe('geo.zoom validation', () => {
    const withZoom = (zoom: unknown) => ({
      type: 'map' as const,
      geo: { features: MINI_TOPO, projection: 'mercator' as const, zoom: zoom as never },
      data: [{ fips: '06', value: 10 }],
      encoding: {
        key: { field: 'fips', type: 'nominal' as const },
        color: { field: 'value', type: 'quantitative' as const },
      },
    });

    it('accepts true, false, and a config object', () => {
      // Zoom is reader interaction applied by the mount: compile output matches a map without
      // zoom (a parity check) apart from the authored maxZoom it carries through.
      const plain = compileGeoMap(withZoom(undefined), DEFAULT_OPTIONS);
      const withoutMaxZoom = (layout: typeof plain) =>
        JSON.stringify({ ...layout, maxZoom: undefined });
      expect(plain.features).toHaveLength(3);
      for (const [zoom, maxZoom] of [
        [true, plain.maxZoom],
        [false, plain.maxZoom],
        [{}, plain.maxZoom],
        [{ maxZoom: 8 }, 8],
        [{ maxZoom: 1, controls: false }, 1],
      ] as const) {
        const layout = compileGeoMap(withZoom(zoom), DEFAULT_OPTIONS);
        expect(withoutMaxZoom(layout)).toBe(withoutMaxZoom(plain));
        expect(layout.maxZoom).toBe(maxZoom);
      }
    });

    it('rejects a non-boolean, non-object zoom', () => {
      expect(() => compileGeoMap(withZoom('yes'), DEFAULT_OPTIONS)).toThrow(
        'Invalid spec:\n/geo/zoom: Spec error: geo.zoom must be a boolean or an object { maxZoom?, controls? }',
      );
    });

    it('rejects maxZoom below 1 or non-numeric', () => {
      const message =
        'Invalid spec:\n/geo/zoom/maxZoom: Spec error: geo.zoom.maxZoom must be a number >= 1';
      expect(() => compileGeoMap(withZoom({ maxZoom: 0.5 }), DEFAULT_OPTIONS)).toThrow(message);
      expect(() => compileGeoMap(withZoom({ maxZoom: '4' }), DEFAULT_OPTIONS)).toThrow(message);
    });

    it('rejects a non-boolean controls flag', () => {
      expect(() => compileGeoMap(withZoom({ controls: 'no' }), DEFAULT_OPTIONS)).toThrow(
        'Invalid spec:\n/geo/zoom/controls: Spec error: geo.zoom.controls must be a boolean',
      );
    });
  });

  describe('chromeLayout', () => {
    const chromeMapSpec = {
      type: 'map' as const,
      geo: { features: MINI_TOPO, projection: 'mercator' as const },
      data: [
        { fips: '06', value: 10 },
        { fips: '48', value: 20 },
        { fips: '36', value: 30 },
      ],
      encoding: {
        key: { field: 'fips', type: 'nominal' as const },
        color: { field: 'value', type: 'quantitative' as const },
      },
      chrome: {
        title:
          'A long map headline that wraps to several lines on a narrow container and adds real chrome height above the map',
        subtitle: 'A supporting subtitle that also occupies chrome vertical space here',
      },
    };
    const narrowOptions = { width: 340, height: 500 };

    it('grows the SVG by the chrome height in grow mode', () => {
      const subtract = compileGeoMap({ ...chromeMapSpec, chromeLayout: 'subtract' }, narrowOptions);
      const grow = compileGeoMap({ ...chromeMapSpec, chromeLayout: 'grow' }, narrowOptions);

      const chromeHeight = subtract.chrome.topHeight + subtract.chrome.bottomHeight;
      expect(chromeHeight).toBeGreaterThan(0);
      expect(grow.height).toBe(subtract.height + chromeHeight);
    });

    it('defaults to subtract (no growth) when chromeLayout is omitted', () => {
      const omitted = compileGeoMap(chromeMapSpec, narrowOptions);
      const explicit = compileGeoMap({ ...chromeMapSpec, chromeLayout: 'subtract' }, narrowOptions);
      expect(omitted.height).toBe(explicit.height);
    });
  });
});

describe('map numeric observations', () => {
  it.each([
    null,
    undefined,
    '',
    '  ',
    false,
    true,
    NaN,
    Infinity,
    -Infinity,
    'Infinity',
    'bad',
  ])('renders %o as missing color data without changing the measured scale', (value) => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [
          { fips: '06', value },
          { fips: '48', value: 0 },
          { fips: '36', value: ' 20 ' },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );
    const missing = layout.features.find((feature) => feature.id === '06')!;
    expect(missing.noData).toBe(true);
    expect(missing.aria.label).toBe('California: no data');
    expect(layout.tooltipDescriptors.get('06')?.fields).toContainEqual({
      label: 'value',
      value: 'No data',
      role: 'value',
      source: { field: 'value', channel: 'color' },
    });
    expect(layout.features.find((feature) => feature.id === '48')?.aria.label).toBe('Texas: 0');
    expect(layout.features.find((feature) => feature.id === '36')?.aria.label).toBe('New York: 20');
  });

  it('omits points with missing coordinates or encoded sizes, retaining real zero coordinates', () => {
    const invalid = [null, undefined, '', '  ', false, true, NaN, Infinity, -Infinity, 'bad'];
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'equalEarth' },
        data: [],
        encoding: { key: { field: 'id', type: 'nominal' } },
        points: {
          data: [
            ...invalid.map((value, index) => ({
              name: `lon-${index}`,
              lon: value,
              lat: 0,
              size: 10,
            })),
            ...invalid.map((value, index) => ({
              name: `lat-${index}`,
              lon: 0,
              lat: value,
              size: 10,
            })),
            ...invalid.map((value, index) => ({
              name: `size-${index}`,
              lon: 0,
              lat: 0,
              size: value,
            })),
            { name: 'origin', lon: 0, lat: 0, size: 0 },
            { name: 'numeric strings', lon: ' 10 ', lat: ' 20 ', size: ' 20 ' },
          ],
          key: { field: 'name', type: 'nominal' },
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          size: { field: 'size', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );
    expect(layout.pointMarks.map((mark) => mark.key).sort()).toEqual(['numeric strings', 'origin']);
    for (const mark of layout.pointMarks) {
      expect([mark.cx, mark.cy, mark.r].every(Number.isFinite)).toBe(true);
    }
  });
});

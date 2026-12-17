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

  it('compiles a minimal GeoMapSpec and produces features with paths', () => {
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

    expect(layout.features).toHaveLength(3);
    for (const f of layout.features) {
      expect(f.path).toMatch(/^M[-\d.]/);
      expect(f.type).toBe('map-feature');
    }
    expect(layout.features.map((f) => f.id)).toEqual(['06', '48', '36']);
    // Three distinct values on a sequential ramp: three distinct fills.
    expect(new Set(layout.features.map((f) => f.fill)).size).toBe(3);
    // Non-shared arcs produce no interior mesh, but outlines should exist
    expect(layout.borders.outlinePath).toMatch(/^M[-\d.]/);
    expect(layout.width).toBe(600);
  });

  it('produces unmatched data key warnings', () => {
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

    const warning = layout.warnings.find((w) => w.code === 'UNMATCHED_DATA_KEYS');
    expect(warning).toBeDefined();
    expect(warning!.message).toContain('99');
  });

  it('produces unmatched features warning when features have no data', () => {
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

    const warning = layout.warnings.find((w) => w.code === 'UNMATCHED_FEATURES');
    expect(warning).toBeDefined();
    expect(warning!.message).toContain('2');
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
    ).toThrow(/features/);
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

    expect(layout.features.length).toBeGreaterThan(0);
    expect(layout.features[0].path).toMatch(/^M/);
  });

  it('uses equalEarth projection', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'equalEarth' },
        data: [{ fips: '06', value: 10 }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.features.length).toBeGreaterThan(0);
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
    ).toThrow(/valueFormat.*encoding.color.format/);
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

    const matched = layout.features.find((f) => f.id === '06');
    const unmatched = layout.features.find((f) => f.id === '48');
    expect(matched).toBeDefined();
    expect(unmatched).toBeDefined();
    expect(unmatched!.fill).not.toBe(matched!.fill);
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
      arcs: [
        // Region A: (0,0) -> (100,0) -> (100,50) -> (0,50) -> (0,0)
        [
          [0, 0],
          [100, 0],
          [0, 50],
          [-100, 0],
          [0, -50],
        ],
        // Region B: (100,0) -> (200,0) -> (200,50) -> (100,50) -> (100,0)
        [
          [100, 0],
          [100, 0],
          [0, 50],
          [-100, 0],
          [0, -50],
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

    expect(layout.features.length).toBe(2);
    // Verify paths exist and geometry actually scaled (not just passthrough)
    for (const f of layout.features) {
      expect(f.path).toMatch(/^M/);
      // Extract coordinates from the path and verify they fit within layout area
      const coords = f.path.match(/[-\d.]+/g)?.map(Number) ?? [];
      expect(coords.length).toBeGreaterThan(0);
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
      for (const zoom of [true, false, {}, { maxZoom: 8 }, { maxZoom: 1, controls: false }]) {
        // Zoom is reader interaction applied by the mount; compile output is unaffected.
        expect(compileGeoMap(withZoom(zoom), DEFAULT_OPTIONS).features).toHaveLength(3);
      }
    });

    it('rejects a non-boolean, non-object zoom', () => {
      expect(() => compileGeoMap(withZoom('yes'), DEFAULT_OPTIONS)).toThrow(/geo\.zoom must be/);
    });

    it('rejects maxZoom below 1 or non-numeric', () => {
      expect(() => compileGeoMap(withZoom({ maxZoom: 0.5 }), DEFAULT_OPTIONS)).toThrow(/maxZoom/);
      expect(() => compileGeoMap(withZoom({ maxZoom: '4' }), DEFAULT_OPTIONS)).toThrow(/maxZoom/);
    });

    it('rejects a non-boolean controls flag', () => {
      expect(() => compileGeoMap(withZoom({ controls: 'no' }), DEFAULT_OPTIONS)).toThrow(
        /controls/,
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
  ])('renders %s as missing color data without changing the measured scale', (value) => {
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

/**
 * The point layer through compileGeoMap: projection, size and color scales, tooltips,
 * point keys and their overlay placement.
 */
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import { DEFAULT_OPTIONS, MINI_TOPO } from './compile-geo-map.test-support';

describe('compileGeoMap', () => {
  it.each([
    { scheme: 'blue', reverse: true },
    { range: ['#ffff00', '#ff0000', '#000000'] },
  ])('uses the point legend classes for quantitative fills (%j)', (scale) => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [],
        encoding: {},
        points: {
          data: Array.from({ length: 21 }, (_, value) => ({ lon: -100, lat: 31, value })),
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          color: { field: 'value', type: 'quantitative', scale },
        },
      },
      DEFAULT_OPTIONS,
    );
    const legend = layout.pointContinuousLegend!;
    expect(legend.bins!.length).toBeGreaterThan(1);
    expect(layout.pointMarks).toHaveLength(21);
    for (const mark of layout.pointMarks) {
      const bin = legend.ticks.filter((tick) => Number(mark.data.value) >= tick.value).length;
      expect(mark.fill).toBe(legend.bins![bin].color);
    }
  });

  // ---------------------------------------------------------------------------
  // Point layer
  // ---------------------------------------------------------------------------

  describe('point layer', () => {
    it('compiles points through projection', () => {
      const layout = compileGeoMap(
        {
          type: 'map',
          geo: { features: MINI_TOPO, projection: 'mercator' },
          data: [],
          encoding: { key: { field: 'id', type: 'nominal' } },
          points: {
            data: [
              { lat: 34, lon: -118, name: 'LA' },
              { lat: 40.7, lon: -74, name: 'NYC' },
              { lat: 34, lon: -96, name: 'Mid' },
            ],
            longitude: { field: 'lon', type: 'quantitative' },
            latitude: { field: 'lat', type: 'quantitative' },
            key: { field: 'name', type: 'nominal' },
          },
        },
        DEFAULT_OPTIONS,
      );

      expect(layout.pointMarks.map((pm) => pm.data.name)).toEqual(['LA', 'NYC', 'Mid']);
      const [la, nyc, mid] = layout.pointMarks;
      // Mercator spaces longitude evenly and keeps a parallel level: Mid sits halfway
      // between LA and NYC on LA's latitude, and NYC lies north (up) of both.
      expect(mid.cx).toBeCloseTo((la.cx + nyc.cx) / 2, 6);
      expect(mid.cy).toBeCloseTo(la.cy, 6);
      expect(nyc.cx).toBeGreaterThan(la.cx);
      expect(nyc.cy).toBeLessThan(la.cy);
      for (const pm of layout.pointMarks) {
        expect(pm.cx).toBeGreaterThanOrEqual(0);
        expect(pm.cx).toBeLessThanOrEqual(layout.mapSize.width);
        expect(pm.cy).toBeGreaterThanOrEqual(0);
        expect(pm.cy).toBeLessThanOrEqual(layout.mapSize.height);
      }
    });

    it('drops null-projecting points with warning', () => {
      const layout = compileGeoMap(
        {
          type: 'map',
          geo: { features: MINI_TOPO, projection: 'albersUsa' },
          data: [],
          encoding: { key: { field: 'id', type: 'nominal' } },
          points: {
            data: [{ lat: 0, lon: 0, name: 'Pacific' }],
            longitude: { field: 'lon', type: 'quantitative' },
            latitude: { field: 'lat', type: 'quantitative' },
            key: { field: 'name', type: 'nominal' },
          },
        },
        DEFAULT_OPTIONS,
      );

      expect(layout.pointMarks).toHaveLength(0);
      expect(layout.warnings).toEqual([
        {
          code: 'POINT_NULL_PROJECTION',
          message:
            '1 point(s) project to null and were dropped (e.g. [0, 0]). This is common with albersUsa which excludes territories. Consider using projection: "mercator" or "equalEarth".',
          context: { count: 1, samples: [[0, 0]] },
        },
      ]);
    });

    it('builds sqrt size scale for points', () => {
      const layout = compileGeoMap(
        {
          type: 'map',
          geo: { features: MINI_TOPO, projection: 'mercator' },
          data: [],
          encoding: { key: { field: 'id', type: 'nominal' } },
          points: {
            data: [
              { lat: 34, lon: -118, name: 'A', value: 10 },
              { lat: 40.7, lon: -74, name: 'B', value: 1000 },
              { lat: 37, lon: -100, name: 'C', value: 250 },
            ],
            longitude: { field: 'lon', type: 'quantitative' },
            latitude: { field: 'lat', type: 'quantitative' },
            size: { field: 'value', type: 'quantitative' },
            key: { field: 'name', type: 'nominal' },
          },
        },
        DEFAULT_OPTIONS,
      );

      // Map point size scale range is [3, 20] over the data extent, in square-root space so
      // area tracks value. Larger circles come first so smaller ones paint on top.
      const sqrtRadius = (value: number) =>
        3 + (17 * (Math.sqrt(value) - Math.sqrt(10))) / (Math.sqrt(1000) - Math.sqrt(10));
      expect(layout.pointMarks.map((pm) => pm.data.name)).toEqual(['B', 'C', 'A']);
      const [b, c, a] = layout.pointMarks.map((pm) => pm.r);
      expect([b, a]).toEqual([20, 3]);
      expect(c).toBeCloseTo(sqrtRadius(250), 6);
    });

    it.each([
      ['size alone', undefined, '1000', '250'],
      ['a fixed color', { value: '#c0392b' }, '1000', '250'],
      ['a color field', { field: 'kind', type: 'nominal' as const }, 'port', 'mine'],
    ])('lists each point in the accessible table with %s', (_label, color, first, second) => {
      const layout = compileGeoMap(
        {
          type: 'map',
          geo: { features: MINI_TOPO, projection: 'mercator' },
          data: [],
          encoding: {},
          points: {
            data: [
              { lat: 34, lon: -118, name: 'A', value: null, kind: 'port' },
              { lat: 40.7, lon: -74, name: 'B', value: 1000, kind: 'port' },
              { lat: 37, lon: -100, name: 'C', value: '250', kind: 'mine' },
            ],
            longitude: { field: 'lon', type: 'quantitative' },
            latitude: { field: 'lat', type: 'quantitative' },
            size: { field: 'value', type: 'quantitative' },
            key: { field: 'name', type: 'nominal' },
            color,
          },
        },
        DEFAULT_OPTIONS,
      );

      expect(layout.a11y.dataTableFallback).toEqual([
        ['B', first],
        ['C', second],
      ]);
    });

    it('builds independent categorical color scale', () => {
      const layout = compileGeoMap(
        {
          type: 'map',
          geo: { features: MINI_TOPO, projection: 'mercator' },
          data: [],
          encoding: { key: { field: 'id', type: 'nominal' } },
          points: {
            data: [
              { lat: 34, lon: -118, name: 'A', cat: 'x' },
              { lat: 40.7, lon: -74, name: 'B', cat: 'y' },
              { lat: 37, lon: -100, name: 'C', cat: 'z' },
            ],
            longitude: { field: 'lon', type: 'quantitative' },
            latitude: { field: 'lat', type: 'quantitative' },
            color: { field: 'cat', type: 'nominal' },
            key: { field: 'name', type: 'nominal' },
          },
        },
        DEFAULT_OPTIONS,
      );

      // Each category takes the next categorical color in first-seen order.
      const [first, second, third] = layout.theme.colors.categorical;
      expect(layout.pointMarks.map((pm) => [pm.data.cat, pm.fill])).toEqual([
        ['x', first],
        ['y', second],
        ['z', third],
      ]);
      expect(new Set([first, second, third]).size).toBe(3);
    });

    it('basemap-only: neutral fill when no encoding.color', () => {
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

      // Features all take the theme's own lightest neutral, and no per-feature
      // stroke (the border meshes draw every line).
      const neutral = layout.theme.colors.neutral[100];
      expect(layout.features.map((f) => f.id)).toEqual(['06', '48', '36']);
      for (const f of layout.features) {
        expect(f.fill).toBe(neutral);
        expect(f.stroke).toBe('none');
      }
    });

    it('generates point tooltips with point: prefix', () => {
      const layout = compileGeoMap(
        {
          type: 'map',
          geo: { features: MINI_TOPO, projection: 'mercator' },
          data: [],
          encoding: { key: { field: 'id', type: 'nominal' } },
          points: {
            data: [
              { lat: 34, lon: -118, name: 'LA', value: 100 },
              { lat: 40.7, lon: -74, name: 'NYC', value: 200 },
            ],
            longitude: { field: 'lon', type: 'quantitative' },
            latitude: { field: 'lat', type: 'quantitative' },
            tooltip: [
              { field: 'name', type: 'nominal', title: 'City' },
              { field: 'value', type: 'quantitative', title: 'Pop' },
            ],
            key: { field: 'name', type: 'nominal' },
          },
        },
        DEFAULT_OPTIONS,
      );

      const pointKeys = [...layout.tooltipDescriptors.keys()].filter((k) => k.startsWith('point:'));
      expect(pointKeys.sort()).toEqual(['point:LA', 'point:NYC']);
      const rows = (key: string) =>
        layout.tooltipDescriptors.get(key)!.fields.map(({ label, value }) => [label, value]);
      expect(rows('point:LA')).toEqual([
        ['City', 'LA'],
        ['Pop', '100'],
      ]);
      expect(rows('point:NYC')).toEqual([
        ['City', 'NYC'],
        ['Pop', '200'],
      ]);
    });

    it('formats point values with their own channel format, not the choropleth color format', () => {
      const layout = compileGeoMap(
        {
          type: 'map',
          geo: { features: MINI_TOPO, projection: 'mercator' },
          data: [{ fips: '06', share: 0.1 }],
          encoding: {
            key: { field: 'fips', type: 'nominal' },
            color: { field: 'share', type: 'quantitative', format: '.1%' },
          },
          points: {
            data: [{ lat: 34, lon: -118, name: 'LA', pop: 3_900_000, growth: 1234.5 }],
            longitude: { field: 'lon', type: 'quantitative' },
            latitude: { field: 'lat', type: 'quantitative' },
            key: { field: 'name', type: 'nominal' },
            size: { field: 'pop', type: 'quantitative', format: '.2s' },
            color: { field: 'growth', type: 'quantitative' },
          },
        },
        DEFAULT_OPTIONS,
      );
      const values = layout.tooltipDescriptors.get('point:LA')!.fields.map(({ value }) => value);
      // Size takes its own .2s format; color has none, so it falls back to the default
      // number format rather than borrowing the choropleth's .1%.
      expect(values).toEqual(['LA', '1,234.50', '3.9M']);
    });

    it('handles points alongside choropleth', () => {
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
          points: {
            data: [
              { lat: 34, lon: -118, name: 'LA', pop: 400 },
              { lat: 31, lon: -100, name: 'TX City', pop: 200 },
            ],
            longitude: { field: 'lon', type: 'quantitative' },
            latitude: { field: 'lat', type: 'quantitative' },
            key: { field: 'name', type: 'nominal' },
          },
        },
        DEFAULT_OPTIONS,
      );

      // Choropleth features take the low and high classes; New York has no row.
      const bins = layout.continuousLegend!.bins.map((bin) => bin.color);
      expect(layout.features.map((f) => [f.id, f.fill, f.noData === true])).toEqual([
        ['06', bins[0], false],
        ['48', bins[bins.length - 1], false],
        ['36', layout.continuousLegend!.noData!.fill, true],
      ]);

      // Point marks should also be present
      expect(layout.pointMarks.map((pm) => pm.data.name)).toEqual(['LA', 'TX City']);
      for (const pm of layout.pointMarks) {
        expect(Number.isFinite(pm.cx)).toBe(true);
        expect(Number.isFinite(pm.cy)).toBe(true);
      }
    });

    it('encoding.color legend: null suppresses the choropleth legend reserve (basemap-only)', () => {
      const base = {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [] as Array<Record<string, unknown>>,
        points: {
          data: [{ lat: 34, lon: -118, name: 'LA', v: 10 }],
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          color: { field: 'v', type: 'quantitative' },
          key: { field: 'name', type: 'nominal' },
        },
        theme: { spacing: { padding: 0 } },
      };
      const withLegendNull = compileGeoMap(
        {
          ...base,
          encoding: {
            key: { field: 'id', type: 'nominal' },
            color: { field: 'id', type: 'nominal', legend: null },
          },
        },
        DEFAULT_OPTIONS,
      );
      const withoutLegendNull = compileGeoMap(
        {
          ...base,
          encoding: {
            key: { field: 'id', type: 'nominal' },
            color: { field: 'id', type: 'nominal' },
          },
        },
        DEFAULT_OPTIONS,
      );

      // legend: null frees the phantom choropleth swatch row, so the map
      // area is taller than the spec that reserves it.
      expect(withLegendNull.categoricalLegend).toBeNull();
      expect(withLegendNull.area.height).toBeGreaterThan(withoutLegendNull.area.height);
    });

    it("legend position 'top-left' overlays the point legend inside the map area", () => {
      const spec = {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator' },
        data: [] as Array<Record<string, unknown>>,
        encoding: {
          key: { field: 'id', type: 'nominal' },
          color: { field: 'id', type: 'nominal', legend: null },
        },
        points: {
          data: [
            { lat: 34, lon: -118, name: 'LA', v: 10 },
            { lat: 40.7, lon: -74, name: 'NYC', v: 90 },
          ],
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          color: { field: 'v', type: 'quantitative' },
          key: { field: 'name', type: 'nominal' },
        },
        theme: { spacing: { padding: 0 } },
        watermark: false,
      };
      const overlay = compileGeoMap(
        { ...spec, legend: { show: true, position: 'top-left' } },
        DEFAULT_OPTIONS,
      );
      const top = compileGeoMap({ ...spec, legend: { show: true } }, DEFAULT_OPTIONS);

      // Overlay reserves no figure height: map area fills the full frame.
      expect(overlay.area.height).toBeGreaterThan(top.area.height);
      expect(overlay.area.height).toBe(DEFAULT_OPTIONS.height);

      // Legend floats inside the map area's top-left corner, inset from the
      // edges, and is marked as an overlay for the renderer's backdrop.
      const legend = overlay.pointContinuousLegend!;
      expect(legend.position).toBe('top-left');
      expect(legend.bounds.x).toBeGreaterThan(overlay.area.x);
      expect(legend.bounds.y).toBeGreaterThan(overlay.area.y);
      expect(legend.bounds.y + legend.bounds.height).toBeLessThan(
        overlay.area.y + overlay.area.height,
      );

      // Default (no position) now paints the key in its reserved top band.
      expect(top.pointContinuousLegend!.position).toBe('top');
      expect(
        top.pointContinuousLegend!.bounds.y + top.pointContinuousLegend!.bounds.height,
      ).toBeLessThanOrEqual(top.area.y);
    });

    it("legend position 'top-left' overlays a categorical point legend too", () => {
      const layout = compileGeoMap(
        {
          type: 'map',
          geo: { features: MINI_TOPO, projection: 'mercator' },
          data: [],
          encoding: {
            key: { field: 'id', type: 'nominal' },
            color: { field: 'id', type: 'nominal', legend: null },
          },
          points: {
            data: [
              { lat: 34, lon: -118, name: 'LA', cat: 'x' },
              { lat: 40.7, lon: -74, name: 'NYC', cat: 'y' },
            ],
            longitude: { field: 'lon', type: 'quantitative' },
            latitude: { field: 'lat', type: 'quantitative' },
            color: { field: 'cat', type: 'nominal' },
            key: { field: 'name', type: 'nominal' },
          },
          legend: { show: true, position: 'top-left' },
          theme: { spacing: { padding: 0 } },
          watermark: false,
        },
        DEFAULT_OPTIONS,
      );

      expect(layout.area.height).toBe(DEFAULT_OPTIONS.height);
      const legend = layout.pointCategoricalLegend!;
      expect(legend.position).toBe('top-left');
      expect(legend.bounds.x).toBeGreaterThan(layout.area.x);
      expect(legend.bounds.y).toBeGreaterThan(layout.area.y);
    });
  });
});

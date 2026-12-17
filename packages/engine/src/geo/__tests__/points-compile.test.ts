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
            ],
            longitude: { field: 'lon', type: 'quantitative' },
            latitude: { field: 'lat', type: 'quantitative' },
            key: { field: 'name', type: 'nominal' },
          },
        },
        DEFAULT_OPTIONS,
      );

      expect(layout.pointMarks).toHaveLength(2);
      for (const pm of layout.pointMarks) {
        expect(Number.isFinite(pm.cx)).toBe(true);
        expect(Number.isFinite(pm.cy)).toBe(true);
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
      const warning = layout.warnings.find((w) => w.code === 'POINT_NULL_PROJECTION');
      expect(warning!.message).toContain('1 point(s) project to null');
      expect(warning!.context).toEqual({ count: 1, samples: [[0, 0]] });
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
            ],
            longitude: { field: 'lon', type: 'quantitative' },
            latitude: { field: 'lat', type: 'quantitative' },
            size: { field: 'value', type: 'quantitative' },
            key: { field: 'name', type: 'nominal' },
          },
        },
        DEFAULT_OPTIONS,
      );

      expect(layout.pointMarks).toHaveLength(2);
      const radii = layout.pointMarks.map((pm) => pm.r);
      expect(radii[0]).not.toBe(radii[1]);
      // Map point size scale range is [3, 20]
      for (const r of radii) {
        expect(r).toBeGreaterThanOrEqual(3);
        expect(r).toBeLessThanOrEqual(20);
      }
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

      expect(layout.pointMarks).toHaveLength(3);
      const fills = layout.pointMarks.map((pm) => pm.fill);
      // 3 different categories should produce 3 different colors
      expect(new Set(fills).size).toBe(3);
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
      expect(pointKeys).toHaveLength(2);
      expect(pointKeys).toContain('point:LA');
      expect(pointKeys).toContain('point:NYC');

      const laTooltip = layout.tooltipDescriptors.get('point:LA');
      expect(laTooltip).toBeDefined();
      expect(laTooltip!.fields).toHaveLength(2);
      expect(laTooltip!.fields[0].label).toBe('City');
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
      expect(values).toContain('3.9M');
      expect(values.some((value) => value.includes('%'))).toBe(false);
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

      // Choropleth features should have color-encoded fills
      const matchedFeature = layout.features.find((f) => f.id === '06');
      const unmatchedFeature = layout.features.find((f) => f.id === '36');
      expect(matchedFeature!.fill).not.toBe(unmatchedFeature!.fill);

      // Point marks should also be present
      expect(layout.pointMarks).toHaveLength(2);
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

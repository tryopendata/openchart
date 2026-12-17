/**
 * Focus resolution: feature and point focus targets, padding and unmatched focus warnings.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import { DEFAULT_OPTIONS, MINI_TOPO } from './compile-geo-map.test-support';

describe('compileGeoMap', () => {
  // ---------------------------------------------------------------------------
  // Focus resolution
  // ---------------------------------------------------------------------------

  it('geo.focus as single string produces layout.focus with matching bounds', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator', focus: '36' },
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

    const newYork = layout.features.find((feature) => feature.id === '36')!;
    expect(newYork.bounds.width).toBeGreaterThan(0);
    expect(layout.focus).toEqual({ target: { ...newYork.bounds, padding: 16 }, ids: ['36'] });
  });

  it('geo.focus as array produces union bounds', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator', focus: ['36', '06'] },
        data: [
          { fips: '06', value: 10 },
          { fips: '36', value: 30 },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    const bounds = (id: string) => layout.features.find((feature) => feature.id === id)!.bounds;
    const [california, newYork] = [bounds('06'), bounds('36')];
    // California sits west and New York north, so the union takes a corner from each.
    expect(layout.focus).toEqual({
      target: {
        x: california.x,
        y: newYork.y,
        width: newYork.x + newYork.width - california.x,
        height: california.y + california.height - newYork.y,
        padding: 16,
      },
      ids: ['06', '36'],
    });
  });

  it('geo.focus object form with custom padding', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: {
          features: MINI_TOPO,
          projection: 'mercator',
          focus: { features: '36', padding: 32 },
        },
        data: [{ fips: '36', value: 30 }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    const newYork = layout.features.find((feature) => feature.id === '36')!;
    expect(layout.focus).toEqual({ target: { ...newYork.bounds, padding: 32 }, ids: ['36'] });
  });

  it('geo.focus: null produces layout.focus: null', () => {
    const spec = {
      type: 'map',
      geo: { features: MINI_TOPO, projection: 'mercator', focus: null },
      data: [{ fips: '06', value: 10 }],
      encoding: {
        key: { field: 'fips', type: 'nominal' },
        color: { field: 'value', type: 'quantitative' },
      },
    } satisfies GeoMapSpec;
    const layout = compileGeoMap(spec, DEFAULT_OPTIONS);
    // The same map focused on California has a target, so null is what clears it.
    const focused = compileGeoMap({ ...spec, geo: { ...spec.geo, focus: '06' } }, DEFAULT_OPTIONS);

    expect(focused.focus?.ids).toEqual(['06']);
    expect(layout.focus).toBeNull();
  });

  it('geo.focus { points: true } fits the point cluster, not any feature', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: {
          features: MINI_TOPO,
          projection: 'mercator',
          focus: { points: true, padding: 4 },
        },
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

    const [la, nyc] = layout.pointMarks;
    expect(layout.pointMarks).toHaveLength(2);
    // The target spans the two point centers: LA sits west and south of NYC. No feature
    // ids, because an all-points focus dims no features.
    expect(layout.focus).toEqual({
      target: { x: la.cx, y: nyc.cy, width: nyc.cx - la.cx, height: la.cy - nyc.cy, padding: 4 },
      ids: [],
    });
    // The fitted cluster must be smaller than the full map extent.
    expect(layout.focus!.target.width).toBeLessThan(layout.mapSize.width);
  });

  it('geo.focus { points: { field, value } } fits only the matching subset', () => {
    const opts = {
      data: [
        { lat: 34, lon: -118, name: 'LA', rating: 'A' },
        { lat: 40.7, lon: -74, name: 'NYC', rating: 'F' },
      ],
      longitude: { field: 'lon', type: 'quantitative' as const },
      latitude: { field: 'lat', type: 'quantitative' as const },
      key: { field: 'name', type: 'nominal' as const },
    };
    const all = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator', focus: { points: true } },
        data: [],
        encoding: { key: { field: 'id', type: 'nominal' } },
        points: opts,
      },
      DEFAULT_OPTIONS,
    );
    const subset = compileGeoMap(
      {
        type: 'map',
        geo: {
          features: MINI_TOPO,
          projection: 'mercator',
          focus: { points: { field: 'rating', value: 'A' } },
        },
        data: [],
        encoding: { key: { field: 'id', type: 'nominal' } },
        points: opts,
      },
      DEFAULT_OPTIONS,
    );

    const la = subset.pointMarks[0];
    // A lone point gets the 1px minimum box at its own center.
    expect(subset.focus).toEqual({
      target: { x: la.cx, y: la.cy, width: 1, height: 1, padding: 16 },
      ids: [],
    });
    // One point vs two: the subset target is strictly smaller than the all-points target.
    expect(subset.focus!.target.width).toBeLessThan(all.focus!.target.width);
  });

  it('geo.focus { points: { field, value } } with no match emits FOCUS_UNMATCHED', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: {
          features: MINI_TOPO,
          projection: 'mercator',
          focus: { points: { field: 'rating', value: 'Z' } },
        },
        data: [],
        encoding: { key: { field: 'id', type: 'nominal' } },
        points: {
          data: [{ lat: 34, lon: -118, name: 'LA', rating: 'A' }],
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          key: { field: 'name', type: 'nominal' },
        },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.focus).toBeNull();
    expect(layout.warnings).toEqual([
      {
        code: 'FOCUS_UNMATCHED',
        message: 'geo.focus.points is set but no points match { field: "rating", value: "Z" }',
        context: {},
      },
    ]);
  });

  it('geo.focus { points: true } with no points emits FOCUS_UNMATCHED and no focus', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: {
          features: MINI_TOPO,
          projection: 'mercator',
          focus: { points: true },
        },
        data: [{ fips: '06', value: 10 }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.focus).toBeNull();
    expect(layout.warnings.filter((w) => w.code === 'FOCUS_UNMATCHED')).toEqual([
      {
        code: 'FOCUS_UNMATCHED',
        message: 'geo.focus.points is set but the map has no points to fit',
        context: {},
      },
    ]);
  });

  it('unknown focus id emits FOCUS_UNMATCHED warning', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: MINI_TOPO, projection: 'mercator', focus: '99' },
        data: [{ fips: '06', value: 10 }],
        encoding: {
          key: { field: 'fips', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      DEFAULT_OPTIONS,
    );

    expect(layout.warnings.filter((w) => w.code === 'FOCUS_UNMATCHED')).toMatchObject([
      { message: 'geo.focus references feature id(s) not found in the map: 99' },
    ]);
    expect(layout.focus).toBeNull();
  });

  it('no focus specified produces layout.focus: null', () => {
    const spec = {
      type: 'map',
      geo: { features: MINI_TOPO, projection: 'mercator' },
      data: [{ fips: '06', value: 10 }],
      encoding: {
        key: { field: 'fips', type: 'nominal' },
        color: { field: 'value', type: 'quantitative' },
      },
    } satisfies GeoMapSpec;
    const layout = compileGeoMap(spec, DEFAULT_OPTIONS);
    const focused = compileGeoMap({ ...spec, geo: { ...spec.geo, focus: '06' } }, DEFAULT_OPTIONS);

    expect(focused.focus?.ids).toEqual(['06']);
    expect(layout.focus).toBeNull();
    expect(layout.warnings.filter((w) => w.code === 'FOCUS_UNMATCHED')).toEqual([]);
  });
});

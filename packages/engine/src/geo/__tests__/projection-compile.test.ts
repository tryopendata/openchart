import type { CompileWarning, GeoMapLayout } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import {
  ECUADOR_TOPO,
  EUROPE_TOPO,
  pathNumbers,
  regionTopology,
  US_TOPO,
} from './fixtures/region-topologies';

const OPTIONS = { width: 600, height: 400 };

const europeData = [
  { id: 'FR', name: 'France', value: 10 },
  { id: 'DE', name: 'Germany', value: 20 },
  { id: 'PL', name: 'Poland', value: 30 },
];

function europeSpec(geo: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  return {
    type: 'map',
    geo: { features: EUROPE_TOPO, ...geo },
    data: europeData,
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
    ...extra,
  };
}

/** Every feature path is drawn with finite numbers inside the layout. */
function expectFeaturesDrawn(layout: GeoMapLayout, ids: string[]) {
  expect(layout.features.map((feature) => String(feature.id)).sort()).toEqual([...ids].sort());
  for (const feature of layout.features) {
    const numbers = pathNumbers(feature.path);
    // A box is four corners: at least eight coordinates.
    expect(numbers.length).toBeGreaterThanOrEqual(8);
    expect(numbers.every(Number.isFinite)).toBe(true);
    expect(feature.bounds.x).toBeGreaterThanOrEqual(-0.5);
    expect(feature.bounds.y).toBeGreaterThanOrEqual(-0.5);
    expect(feature.bounds.x + feature.bounds.width).toBeLessThanOrEqual(layout.area.width + 0.5);
    expect(feature.bounds.y + feature.bounds.height).toBeLessThanOrEqual(layout.area.height + 0.5);
  }
}

const warningCodes = (layout: GeoMapLayout) =>
  (layout.warnings as CompileWarning[]).map((warning) => warning.code);

describe('map projection inference', () => {
  it('draws a European topology with no projection named', () => {
    const layout = compileGeoMap(europeSpec(), OPTIONS);
    expectFeaturesDrawn(layout, ['FR', 'DE', 'PL']);
    expect(warningCodes(layout)).not.toContain('NULL_PROJECTION');
  });

  it('draws a single equatorial country with no projection named', () => {
    const layout = compileGeoMap(
      {
        type: 'map',
        geo: { features: ECUADOR_TOPO },
        data: [{ id: 'EC', value: 4 }],
        encoding: {
          key: { field: 'id', type: 'nominal' },
          color: { field: 'value', type: 'quantitative' },
        },
      },
      OPTIONS,
    );
    expectFeaturesDrawn(layout, ['EC']);
    expect(warningCodes(layout)).not.toContain('NULL_PROJECTION');
  });

  it('draws the inferred projection the same as conicEqualArea named outright', () => {
    const inferred = compileGeoMap(europeSpec(), OPTIONS);
    const named = compileGeoMap(europeSpec({ projection: 'conicEqualArea' }), OPTIONS);
    expect(inferred.features.map((feature) => feature.path)).toEqual(
      named.features.map((feature) => feature.path),
    );
  });

  it('names the inferred conic projection and its parameters in dev mode only', () => {
    const dev = compileGeoMap(europeSpec(), { ...OPTIONS, dev: true });
    const warning = (dev.warnings as CompileWarning[]).find(
      (entry) => entry.code === 'PROJECTION_INFERRED',
    );
    expect(warning?.message).toContain('conicEqualArea');
    expect(warning?.context).toMatchObject({ projection: 'conicEqualArea' });
    const context = warning?.context as { rotate: number[]; parallels: number[] };
    // The three regions span 5 west to 24 east and 42 to 55 north.
    expect(context.rotate[0]).toBeCloseTo(-9.5, 0);
    expect(context.parallels[0]).toBeGreaterThan(43);
    expect(context.parallels[0]).toBeLessThan(46);
    expect(context.parallels[1]).toBeGreaterThan(51);
    expect(context.parallels[1]).toBeLessThan(54);

    // A null projection reads as omitted, so it gets the same notice.
    expect(
      warningCodes(compileGeoMap(europeSpec({ projection: null }), { ...OPTIONS, dev: true })),
    ).toContain('PROJECTION_INFERRED');

    expect(warningCodes(compileGeoMap(europeSpec(), OPTIONS))).not.toContain('PROJECTION_INFERRED');
    expect(
      warningCodes(
        compileGeoMap(europeSpec({ projection: 'conicEqualArea' }), { ...OPTIONS, dev: true }),
      ),
    ).not.toContain('PROJECTION_INFERRED');
  });

  it('still draws a United States topology with albersUsa, silently', () => {
    const usSpec = (geo: Record<string, unknown>) => ({
      type: 'map',
      geo: { features: US_TOPO, ...geo },
      data: [
        { id: '06', value: 1 },
        { id: '48', value: 2 },
        { id: '36', value: 3 },
      ],
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: { field: 'value', type: 'quantitative' },
      },
    });
    const inferred = compileGeoMap(usSpec({}), { ...OPTIONS, dev: true });
    const named = compileGeoMap(usSpec({ projection: 'albersUsa' }), OPTIONS);
    expect(inferred.features.map((feature) => feature.path)).toEqual(
      named.features.map((feature) => feature.path),
    );
    expect(warningCodes(inferred)).not.toContain('PROJECTION_INFERRED');
  });
});

describe('map projections named in the spec', () => {
  const layers = {
    points: {
      data: [
        { city: 'Paris', lon: 2.35, lat: 48.86, size: 11 },
        { city: 'Berlin', lon: 13.4, lat: 52.52, size: 4 },
        { city: 'Warsaw', lon: 21.01, lat: 52.23, size: 2 },
      ],
      longitude: { field: 'lon', type: 'quantitative' },
      latitude: { field: 'lat', type: 'quantitative' },
      size: { field: 'size', type: 'quantitative' },
      key: { field: 'city', type: 'nominal' },
    },
    callouts: [
      {
        id: 'alps',
        anchor: { kind: 'coordinate', space: 'geographic', x: 10, y: 47 },
        text: 'The Alps',
      },
    ],
  };

  it.each([
    'conicEqualArea',
    'conicConformal',
    'azimuthalEqualArea',
    'naturalEarth1',
  ])('%s draws features, points, labels and a callout, with a focus', (projection) => {
    const spec = europeSpec({ projection, focus: 'DE' }, layers);
    (spec.encoding as Record<string, unknown>).text = { field: 'name', type: 'nominal' };
    const layout = compileGeoMap(spec, OPTIONS);

    expectFeaturesDrawn(layout, ['FR', 'DE', 'PL']);
    expect(warningCodes(layout)).not.toContain('NULL_PROJECTION');
    expect(warningCodes(layout)).not.toContain('POINT_NULL_PROJECTION');
    expect(layout.pointMarks.map((mark) => mark.key).sort()).toEqual(['Berlin', 'Paris', 'Warsaw']);
    for (const mark of layout.pointMarks) {
      expect(mark.cx).toBeGreaterThan(0);
      expect(mark.cx).toBeLessThan(layout.area.width);
      expect(mark.cy).toBeGreaterThan(0);
      expect(mark.cy).toBeLessThan(layout.area.height);
    }
    // Paris is west of Berlin, which is west of Warsaw, in every one of these projections.
    const x = Object.fromEntries(layout.pointMarks.map((mark) => [mark.key, mark.cx]));
    expect(x.Paris).toBeLessThan(x.Berlin);
    expect(x.Berlin).toBeLessThan(x.Warsaw);
    expect(layout.labels).toBeDefined();
    expect(JSON.stringify(layout.labels)).not.toMatch(/NaN|null,null/);
  });

  it('draws authored parameters differently from derived ones, and repeatably', () => {
    const config = { type: 'conicConformal', rotate: [-30, 0], parallels: [20, 30] };
    const derived = compileGeoMap(europeSpec({ projection: 'conicConformal' }), OPTIONS);
    const authored = compileGeoMap(europeSpec({ projection: config }), OPTIONS);
    const again = compileGeoMap(europeSpec({ projection: config }), OPTIONS);
    expectFeaturesDrawn(authored, ['FR', 'DE', 'PL']);
    expect(authored.features[0].path).not.toBe(derived.features[0].path);
    expect(again.features.map((feature) => feature.path)).toEqual(
      authored.features.map((feature) => feature.path),
    );
  });

  it('does not write derived parameters into the spec', () => {
    const spec = europeSpec({ projection: { type: 'conicEqualArea' } });
    const before = JSON.stringify(spec.geo.projection);
    compileGeoMap(spec, OPTIONS);
    expect(JSON.stringify(spec.geo.projection)).toBe(before);
  });
});

describe('map projections in insets', () => {
  const island = { id: 'IS', name: 'Island', west: -24, south: 63, east: -13, north: 66.5 };
  const topology = regionTopology([
    { id: 'FR', name: 'France', west: -5, south: 42, east: 8, north: 51 },
    { id: 'DE', name: 'Germany', west: 6, south: 47, east: 15, north: 55 },
    island,
  ]);
  const insetSpec = (main: unknown, inset: Record<string, unknown>) => ({
    type: 'map',
    geo: {
      features: topology,
      projection: main,
      insets: [
        {
          id: 'island',
          label: 'Island',
          featureIds: ['IS'],
          placement: 'bottom-left',
          width: 160,
          ...inset,
        },
      ],
    },
    data: [
      { id: 'FR', value: 1 },
      { id: 'DE', value: 2 },
      { id: 'IS', value: 3 },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
  });
  const insetPath = (layout: GeoMapLayout) => {
    const view = layout.views?.find((entry) => entry.viewId === 'island');
    expect(view?.features.map((feature) => String(feature.id))).toEqual(['IS']);
    const path = view?.features[0].path ?? '';
    expect(pathNumbers(path).every(Number.isFinite)).toBe(true);
    return path;
  };

  it('draws an inset with its own projection config', () => {
    const layout = compileGeoMap(
      insetSpec('conicEqualArea', { projection: { type: 'azimuthalEqualArea' } }),
      { width: 800, height: 600 },
    );
    insetPath(layout);
  });

  it('gives an inset with no projection the main type, derived from the inset features', () => {
    const size = { width: 800, height: 600 };
    const inherited = insetPath(compileGeoMap(insetSpec('conicEqualArea', {}), size));
    const named = insetPath(
      compileGeoMap(insetSpec('conicEqualArea', { projection: 'conicEqualArea' }), size),
    );
    // Parallels fixed for the mainland would shear the island; the inset derives its own.
    const mainlandParallels = insetPath(
      compileGeoMap(
        insetSpec('conicEqualArea', {
          projection: { type: 'conicEqualArea', rotate: [-5, 0], parallels: [44, 53] },
        }),
        size,
      ),
    );
    expect(inherited).toBe(named);
    expect(inherited).not.toBe(mainlandParallels);
  });

  it('still refuses an identity inset under a geographic main map', () => {
    expect(() =>
      compileGeoMap(insetSpec('conicEqualArea', { projection: { type: 'identity' } }), {
        width: 800,
        height: 600,
      }),
    ).toThrowError(expect.objectContaining({ code: 'GEO_INSET_PROJECTION' }));
  });

  it('keeps the main config out of an inset that names no projection', () => {
    const size = { width: 800, height: 600 };
    const main = { type: 'conicEqualArea', rotate: [-5, 0], parallels: [44, 53] };
    const inherited = insetPath(compileGeoMap(insetSpec(main, {}), size));
    const named = insetPath(compileGeoMap(insetSpec(main, { projection: 'conicEqualArea' }), size));
    expect(inherited).toBe(named);
  });
});

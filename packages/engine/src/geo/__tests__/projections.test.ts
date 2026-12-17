import type { GeoProjection } from 'd3-geo';
import { geoBounds, geoConicConformal, geoPath } from 'd3-geo';
import { describe, expect, it } from 'vitest';
import {
  createProjection,
  resolveDefaultProjection,
  resolveProjectionParams,
} from '../projections';
import { boxPolygon, boxRing, FRANCE, pathNumbers } from './fixtures/region-topologies';

/** A topology in the shape the atlases ship: quantized deltas plus a bbox. */
function topo(bbox: number[] | undefined, arcs: number[][][]) {
  return { type: 'Topology', objects: {}, bbox, arcs };
}

describe('resolveDefaultProjection', () => {
  it('infers identity for a pre-projected topology (us-atlas states-albers)', () => {
    expect(resolveDefaultProjection(topo([0, 0, 975, 610], []))).toBe('identity');
  });

  it('infers equalEarth for a world topology', () => {
    expect(resolveDefaultProjection(topo([-180, -90, 180, 83.6], []))).toBe('equalEarth');
  });

  it('infers albersUsa for a small longitude span', () => {
    expect(resolveDefaultProjection(topo([-124.7, 24.5, -66.9, 49.4], []))).toBe('albersUsa');
  });

  it('falls back to albersUsa when the topology carries nothing to measure', () => {
    expect(resolveDefaultProjection(topo(undefined, []))).toBe('albersUsa');
    expect(resolveDefaultProjection(null)).toBe('albersUsa');
  });

  it('measures the arcs when there is no bbox', () => {
    // No transform means the arcs hold absolute coordinates.
    const arcs = [
      [
        [-100, 30],
        [-70, 35],
        [-80, 40],
      ],
    ];
    expect(resolveDefaultProjection({ type: 'Topology', objects: {}, arcs })).toBe('albersUsa');
  });

  it('sums deltas when the topology is quantized', () => {
    // transform present => arcs are delta-encoded, so the running sum is what
    // gets measured: 0 -> 500 -> 1000 in quantized units, scaled to degrees.
    const quantized = {
      type: 'Topology',
      objects: {},
      transform: { scale: [0.001, 0.001], translate: [-100, 30] },
      arcs: [
        [
          [0, 0],
          [500, 100],
          [500, 100],
        ],
      ],
    };
    expect(resolveDefaultProjection(quantized)).toBe('albersUsa');
  });

  it('detects pre-projected coordinates from the arcs alone', () => {
    const arcs = [
      [
        [0, 0],
        [500, 0],
        [0, 300],
      ],
    ];
    expect(resolveDefaultProjection({ type: 'Topology', objects: {}, arcs })).toBe('identity');
  });
});

describe('resolveDefaultProjection outside the United States', () => {
  it.each([
    ['Germany', [5.9, 47.3, 15, 55.1]],
    ['an equatorial country', [-81, -5, -75, 1.5]],
    ['Canada, east of the albersUsa area', [-141, 41.7, -52.6, 70]],
    ['Mexico, south of the albersUsa area', [-117.1, 14.5, -86.7, 32.7]],
  ])('infers conicEqualArea for %s', (_name, bbox) => {
    expect(resolveDefaultProjection(topo(bbox, []))).toBe('conicEqualArea');
  });

  it.each([
    ['the lower 48', [-124.7, 24.5, -66.9, 49.4]],
    ['the lower 48 with Hawaii', [-160.3, 18.9, -66.9, 49.4]],
    ['one state', [-106.6, 25.8, -93.5, 36.5]],
    ['the lower 48 with Puerto Rico', [-124.7, 17.9, -65.2, 49.4]],
  ])('keeps albersUsa for %s', (_name, bbox) => {
    expect(resolveDefaultProjection(topo(bbox, []))).toBe('albersUsa');
  });
});

describe('resolveProjectionParams', () => {
  const france = boxPolygon(FRANCE);
  const bounds = geoBounds(france);
  const [[west, south], [east, north]] = bounds;
  const span = north - south;

  it.each([
    'conicEqualArea',
    'conicConformal',
  ] as const)('derives %s rotation and parallels from the geometry bounds', (type) => {
    const params = resolveProjectionParams(type, france);
    expect(params.rotate?.[0]).toBeCloseTo(-(west + east) / 2, 6);
    expect(params.rotate?.slice(1)).toEqual([0, 0]);
    expect(params.parallels?.[0]).toBeCloseTo(south + span / 6, 6);
    expect(params.parallels?.[1]).toBeCloseTo(south + (5 * span) / 6, 6);
    // France spans 42 to 51 north around 1.5 east; the great-circle edges bulge it slightly.
    expect(Math.abs((params.rotate?.[0] ?? 0) + 1.5)).toBeLessThan(0.01);
    expect(Math.abs((params.parallels?.[0] ?? 0) - 43.5)).toBeLessThan(0.5);
    expect(Math.abs((params.parallels?.[1] ?? 0) - 49.5)).toBeLessThan(0.5);
    expect(params.center).toBeUndefined();
  });

  it('keeps authored parallels and derives the rotation', () => {
    const params = resolveProjectionParams({ type: 'conicEqualArea', parallels: [44, 49] }, france);
    expect(params.parallels).toEqual([44, 49]);
    expect(params.rotate?.[0]).toBeCloseTo(-1.5, 2);
  });

  it('keeps an authored rotation, padded to three angles, and derives the parallels', () => {
    const params = resolveProjectionParams({ type: 'conicConformal', rotate: [-3, 0] }, france);
    expect(params.rotate).toEqual([-3, 0, 0]);
    expect(params.parallels?.[0]).toBeCloseTo(south + span / 6, 6);
  });

  it('passes an authored center through', () => {
    expect(resolveProjectionParams({ type: 'mercator', center: [2, 46] }, france)).toEqual({
      center: [2, 46],
    });
  });

  it('rotates to the antimeridian for geometry that crosses it', () => {
    const crossing = {
      type: 'MultiPolygon' as const,
      coordinates: [
        [boxRing({ west: 170, south: 50, east: 179.9, north: 60 })],
        [boxRing({ west: -179.9, south: 50, east: -170, north: 60 })],
      ],
    };
    const params = resolveProjectionParams('conicEqualArea', crossing);
    expect(Math.abs(Math.abs(params.rotate?.[0] ?? 0) - 180)).toBeLessThan(0.01);
  });

  it('rotates azimuthalEqualArea to the center of the bounds', () => {
    const params = resolveProjectionParams('azimuthalEqualArea', france);
    expect(params.rotate?.[0]).toBeCloseTo(-(west + east) / 2, 6);
    expect(params.rotate?.[1]).toBeCloseTo(-(south + north) / 2, 6);
    expect(params.rotate?.[2]).toBe(0);
    expect(params.parallels).toBeUndefined();
  });

  it.each([
    'mercator',
    'equalEarth',
    'naturalEarth1',
    'identity',
    'albersUsa',
  ] as const)('derives nothing for %s', (type) => {
    expect(resolveProjectionParams(type, france)).toEqual({});
  });

  it('derives nothing, without throwing, for geometry with no bounds', () => {
    const empty = { type: 'GeometryCollection' as const, geometries: [] };
    expect(resolveProjectionParams('conicEqualArea', empty)).toEqual({});
  });
});

describe('createProjection with the regional projections', () => {
  const france = boxPolygon(FRANCE);

  it.each([
    'conicEqualArea',
    'conicConformal',
    'azimuthalEqualArea',
    'naturalEarth1',
  ] as const)('fits %s inside the frame', (type) => {
    const [[x0, y0], [x1, y1]] = geoPath(createProjection(type, 400, 300, france)).bounds(france);
    expect(x0).toBeGreaterThanOrEqual(-0.01);
    expect(y0).toBeGreaterThanOrEqual(-0.01);
    expect(x1).toBeLessThanOrEqual(400.01);
    expect(y1).toBeLessThanOrEqual(300.01);
    // The fit touches the frame on at least one axis.
    expect(Math.max((x1 - x0) / 400, (y1 - y0) / 300)).toBeCloseTo(1, 3);
  });

  it('keeps the geometry inside the inset extent', () => {
    const projection = createProjection('conicEqualArea', 400, 300, france, 20);
    const [[x0, y0], [x1, y1]] = geoPath(projection).bounds(france);
    expect(x0).toBeGreaterThanOrEqual(19.99);
    expect(y0).toBeGreaterThanOrEqual(19.99);
    expect(x1).toBeLessThanOrEqual(380.01);
    expect(y1).toBeLessThanOrEqual(280.01);
  });

  it('draws the central meridian of a derived conic vertical', () => {
    const projection = createProjection('conicEqualArea', 400, 300, france) as GeoProjection;
    const [[west], [east]] = geoBounds(france);
    const meridian = (west + east) / 2;
    const bottom = projection([meridian, 43]);
    const top = projection([meridian, 50]);
    expect(bottom?.[0]).toBeCloseTo(top?.[0] ?? Number.NaN, 4);
    expect(bottom?.[0]).toBeCloseTo(200, 0);
  });

  it('uses authored parallels and rotation', () => {
    const derived = geoPath(createProjection('conicConformal', 400, 300, france))(france);
    const authored = geoPath(
      createProjection(
        { type: 'conicConformal', rotate: [-20, 0], parallels: [10, 20] },
        400,
        300,
        france,
      ),
    )(france);
    expect(authored).not.toBe(derived);
    expect(pathNumbers(authored ?? '').every(Number.isFinite)).toBe(true);
  });

  it('draws an equatorial region whose derived parallels straddle the equator', () => {
    const equator = boxPolygon({ west: -80, south: -4, east: -76, north: 4 });
    const path = geoPath(createProjection('conicEqualArea', 400, 300, equator))(equator) ?? '';
    const numbers = pathNumbers(path);
    expect(numbers.length).toBeGreaterThanOrEqual(8);
    expect(numbers.every(Number.isFinite)).toBe(true);
  });
});

it('fits the path with the authored parallels and rotation', () => {
  const france = boxPolygon(FRANCE);
  const authored = createProjection(
    { type: 'conicConformal', rotate: [-20, 0], parallels: [10, 20] },
    400,
    300,
    france,
  );
  const expected = geoConicConformal()
    .rotate([-20, 0, 0])
    .parallels([10, 20])
    .fitSize([400, 300], france);

  expect(geoPath(authored)(france)).toEqual(geoPath(expected)(france));
});

it('wraps an asymmetric antimeridian midpoint before deriving azimuthal rotation', () => {
  expect(
    resolveProjectionParams('azimuthalEqualArea', {
      type: 'MultiPoint',
      coordinates: [
        [179, -3],
        [-175, 5],
      ],
    }),
  ).toEqual({ rotate: [178, -1, 0] });
});

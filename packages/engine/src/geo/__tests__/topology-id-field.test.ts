import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { topology as buildTopology } from 'topojson-server';
import type { Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../compile-geo-map';
import { resolveMapTopology } from '../feature-source';
import { boxPolygon } from './fixtures/region-topologies';

const NAMES = ['North', 'South', 'East', 'West'];

/** The issue's squares: counter-clockwise rings, so d3-geo needs them rewound. */
function issueTopology(): Topology {
  const square = (x: number) => [
    [x, 40],
    [x + 1, 40],
    [x + 1, 41],
    [x, 41],
    [x, 40],
  ];
  return {
    type: 'Topology',
    objects: {
      areas: {
        type: 'GeometryCollection',
        geometries: NAMES.map((name, i) => ({
          type: 'Polygon',
          arcs: [[i]],
          properties: { name },
        })),
      },
    },
    arcs: NAMES.map((_, i) => square(-100 + i * 2)),
  } as Topology;
}

/** Four touching clockwise squares with shared arcs and no geometry ids. */
function adjacentTopology(): Topology {
  return buildTopology({
    areas: {
      type: 'FeatureCollection',
      features: NAMES.map((name, i) => ({
        type: 'Feature' as const,
        properties: { name },
        geometry: boxPolygon({ west: -100 + i, south: 40, east: -99 + i, north: 41 }),
      })),
    },
  }) as Topology;
}

function compile(features: Topology, objectKey?: string) {
  const spec: GeoMapSpec = {
    type: 'map',
    data: NAMES.map((name, i) => ({ name, value: i + 1 })),
    geo: { features, idField: 'name', ...(objectKey ? { objectKey } : {}) },
    encoding: {
      key: { field: 'name', type: 'nominal' },
      color: { field: 'value', type: 'quantitative', scale: { type: 'linear', domain: [1, 4] } },
    },
  } as GeoMapSpec;
  return compileGeoMap(spec, { width: 600, height: 400 });
}

describe('TopoJSON geometries without ids take them from geo.idField', () => {
  it('joins each region to its own row in the issue repro', () => {
    const layout = compile(issueTopology(), 'areas');
    expect(layout.features.map((feature) => feature.id)).toEqual(NAMES);
    expect(new Set(layout.features.map((feature) => feature.fill)).size).toBe(4);
  });

  it.each([
    ['single view', undefined],
    ['objectKey views path', 'areas'],
  ])('keeps interior and outline borders on the %s', (_, objectKey) => {
    const layout = compile(adjacentTopology(), objectKey);
    expect(layout.features.map((feature) => feature.id)).toEqual(NAMES);
    expect(layout.borders.interiorPath).not.toBe('');
    expect(layout.borders.outlinePath).not.toBe('');
  });

  it('keeps ids a geometry already has, even when idField names another value', () => {
    const topology = adjacentTopology();
    const geometries = (topology.objects.areas as { geometries: Array<{ id?: string }> })
      .geometries;
    geometries[0].id = 'N1';
    const { topology: resolved } = resolveMapTopology(topology, { idField: 'name' });
    const ids = (resolved.objects.areas as { geometries: Array<{ id?: unknown }> }).geometries.map(
      (geometry) => geometry.id,
    );
    expect(ids).toEqual(['N1', 'South', 'East', 'West']);
  });

  it('gives ids to members of nested geometry collections', () => {
    const topology = adjacentTopology();
    const areas = topology.objects.areas as { geometries: unknown[] };
    const [first, second, ...rest] = areas.geometries;
    areas.geometries = [
      { type: 'GeometryCollection', properties: { name: 'Pair' }, geometries: [first, second] },
      ...rest,
    ];
    const { topology: resolved } = resolveMapTopology(topology, { idField: 'name' });
    const resolvedAreas = resolved.objects.areas as {
      geometries: Array<{ id?: unknown; geometries?: Array<{ id?: unknown }> }>;
    };
    expect(resolvedAreas.geometries.map((geometry) => geometry.id)).toEqual([
      'Pair',
      'East',
      'West',
    ]);
    expect(resolvedAreas.geometries[0].geometries?.map((geometry) => geometry.id)).toEqual([
      'North',
      'South',
    ]);
  });

  it('keeps the assigned ids on a topology that had to be rewound', () => {
    const { topology, rewound } = resolveMapTopology(issueTopology(), { idField: 'name' });
    expect(rewound).toEqual(NAMES);
    const ids = (topology.objects.areas as { geometries: Array<{ id?: unknown }> }).geometries.map(
      (geometry) => geometry.id,
    );
    expect(ids).toEqual(NAMES);
  });

  it('returns a topology whose geometries all have ids unchanged', () => {
    const topology = adjacentTopology();
    for (const [i, geometry] of (
      topology.objects.areas as { geometries: Array<{ id?: string }> }
    ).geometries.entries())
      geometry.id = NAMES[i];
    expect(resolveMapTopology(topology, { idField: 'name', rewind: false }).topology).toBe(
      topology,
    );
  });

  it('leaves the input topology untouched after compile', () => {
    const rewound = issueTopology();
    const adjacent = adjacentTopology();
    const before = [structuredClone(rewound), structuredClone(adjacent)];
    compile(rewound, 'areas');
    compile(adjacent);
    expect([rewound, adjacent]).toEqual(before);
  });
});

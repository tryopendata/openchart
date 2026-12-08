import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { renderStaticSVG } from '../static';

const ring = (west: number, south: number, east: number, north: number) => [
  [west, south],
  [west, north],
  [east, north],
  [east, south],
  [west, south],
];
const topology = {
  type: 'Topology',
  bbox: [-5, 42, 15, 55],
  objects: {
    regions: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Polygon', id: 'FR', properties: { name: 'France' }, arcs: [[0]] },
        { type: 'Polygon', id: 'DE', properties: { name: 'Germany' }, arcs: [[1]] },
      ],
    },
  },
  arcs: [ring(-5, 42, 8, 51), ring(6, 47, 15, 55)],
};
const spec = (projection?: GeoMapSpec['geo']['projection']): GeoMapSpec => ({
  type: 'map',
  geo: { features: topology, ...(projection ? { projection } : {}) },
  data: [
    { id: 'FR', value: 10 },
    { id: 'DE', value: 20 },
  ],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'value', type: 'quantitative' },
  },
});
const featurePaths = (svg: string) =>
  [...svg.matchAll(/<path[^>]*class="[^"]*oc-map-feature[^"]*"[^>]*>/g)].map((match) => match[0]);

describe('static map export with regional projections', () => {
  it.each([
    undefined,
    'conicEqualArea',
    'conicConformal',
    'azimuthalEqualArea',
    'naturalEarth1',
    { type: 'conicEqualArea', rotate: [-5, 0], parallels: [44, 53] },
  ] as Array<GeoMapSpec['geo']['projection']>)('draws both regions for %j', (projection) => {
    const svg = renderStaticSVG(spec(projection), { width: 600, height: 400 });
    expect(featurePaths(svg)).toHaveLength(2);
    expect(svg).not.toContain('NaN');
  });

  it('draws the same static map on a second render', () => {
    const options = { width: 600, height: 400 };
    expect(renderStaticSVG(spec('conicEqualArea'), options)).toBe(
      renderStaticSVG(spec('conicEqualArea'), options),
    );
  });
});

import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { afterEach, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createGeoMap } from '../map-mount';

const square = (id: string, x: number) => ({
  type: 'Feature' as const,
  id,
  properties: { name: id },
  geometry: {
    type: 'Polygon' as const,
    coordinates: [
      [
        [x, 35],
        [x + 8, 35],
        [x + 8, 43],
        [x, 43],
        [x, 35],
      ],
    ],
  },
});

const rows = [
  { from: 'A', to: 'B', share: 1, lon: -118, lat: 39 },
  { from: 'B', to: 'C', share: 2, lon: -103, lat: 39 },
  { from: 'C', to: 'D', share: 3, lon: -88, lat: 39 },
  { from: 'D', to: 'A', share: 4, lon: -73, lat: 39 },
  { from: 'A', to: 'C', share: 5, lon: -110, lat: 37 },
];

const spec: GeoMapSpec = {
  type: 'map',
  animation: false,
  geo: {
    projection: 'mercator',
    features: {
      type: 'FeatureCollection',
      features: ['A', 'B', 'C', 'D'].map((id, index) => square(id, -120 + index * 15)),
    },
  },
  data: [],
  encoding: {},
  lines: {
    data: rows,
    feature: { field: 'from', type: 'nominal' },
    feature2: { field: 'to', type: 'nominal' },
    color: { field: 'share', type: 'quantitative' },
  },
  points: {
    data: rows,
    longitude: { field: 'lon', type: 'quantitative' },
    latitude: { field: 'lat', type: 'quantitative' },
    color: { field: 'share', type: 'quantitative' },
  },
};

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()?.();
});

it('leaves the regions undimmed when a binned line or point color key swatch is hovered', () => {
  const container = createContainer();
  const map = createGeoMap(container, spec);
  cleanups.push(() => map.destroy());
  const bins = [...container.querySelectorAll('.oc-legend-bin')];
  expect(bins.length).toBeGreaterThan(1);
  for (const bin of bins) {
    bin.dispatchEvent(new MouseEvent('mouseenter'));
    expect(container.querySelector('.oc-map-features')?.hasAttribute('data-hover')).toBe(false);
    bin.dispatchEvent(new MouseEvent('mouseleave'));
  }
});

it('still dims the other classes when a choropleth key swatch is hovered', () => {
  const container = createContainer();
  const map = createGeoMap(container, {
    ...spec,
    lines: undefined,
    points: undefined,
    geo: { ...spec.geo, idField: 'name' },
    data: ['A', 'B', 'C', 'D'].map((name, index) => ({ name, value: index * 10 })),
    encoding: {
      key: { field: 'name', type: 'nominal' },
      color: { field: 'value', type: 'quantitative', scale: { type: 'quantile' } },
    },
  } as GeoMapSpec);
  cleanups.push(() => map.destroy());
  const bin = container.querySelector('.oc-legend-bin[data-bin-index="1"]')!;
  bin.dispatchEvent(new MouseEvent('mouseenter'));
  expect(container.querySelector('.oc-map-features')?.getAttribute('data-hover')).toBe('1');
});

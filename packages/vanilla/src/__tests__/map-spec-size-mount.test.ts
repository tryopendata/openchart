import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { afterEach, expect, it } from 'vitest';
import { createAutoHeightContainer, createContainer } from '../__test-fixtures__/dom';
import { createGeoMap } from '../map-mount';

const spec: GeoMapSpec = {
  type: 'map',
  geo: {
    projection: 'mercator',
    features: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'region',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0],
                [0, 1],
                [1, 1],
                [1, 0],
                [0, 0],
              ],
            ],
          },
        },
      ],
    },
  },
  data: [{ id: 'region', value: 10 }],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'value', type: 'quantitative' },
  },
  legend: { show: false },
  chrome: { title: 'Population by region', source: 'Test source' },
  animation: false,
};

afterEach(() => document.body.replaceChildren());

it('rejects invalid height updates and keeps the last valid view available for resize and export', () => {
  const host = createContainer(800, 400);
  const map = createGeoMap(host, { ...spec, height: 700 }, { autoResize: false });
  try {
    const readView = () => ({
      box: host.querySelector('svg')?.getAttribute('viewBox'),
      title: host.querySelector('.oc-title')?.textContent,
      path: host.querySelector('.oc-map-feature')?.getAttribute('d'),
    });
    const before = readView();
    expect(before).toEqual({
      box: '0 0 800 700',
      title: 'Population by region',
      path: expect.stringMatching(/^M.+Z$/),
    });

    for (const height of [0, Number.NaN, 'tall']) {
      const invalid = { ...spec, height, chrome: { title: 'Rejected title' } };
      expect(() => Reflect.apply(map.update, map, [invalid])).toThrow(
        '/height: Spec error: height must be a positive finite number',
      );
      expect(readView()).toEqual(before);
    }

    map.resize();
    expect(readView()).toEqual(before);
    const exported = new DOMParser().parseFromString(map.export('svg'), 'image/svg+xml');
    expect(exported.documentElement.getAttribute('viewBox')).toBe(before.box);
    expect(exported.querySelector('.oc-title')?.textContent).toBe(before.title);
    expect(exported.querySelector('.oc-map-feature')?.getAttribute('d')).toBe(before.path);
  } finally {
    map.destroy();
  }
});

it('uses the engine chrome fallback below the minimum map height', () => {
  const host = createAutoHeightContainer(800);
  const map = createGeoMap(host, { ...spec, height: 38 }, { autoResize: false });
  try {
    expect(host.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 800 38');
    expect(host.querySelector('.oc-title')).toBeNull();
  } finally {
    map.destroy();
  }
});

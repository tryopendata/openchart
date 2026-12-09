/**
 * Testing / Map Region Click: fixtures for e2e/chart-map-design/region-click.spec.ts.
 *
 * TwoRegions is issue #200's map (two squares drawn through `objectKey`, so it
 * takes the views path) with animation off; every `onMarkClick` id is pushed
 * onto `window.__mapClicks` for the spec to read.
 *
 * WorldViewsEntrance is issue #198's world-atlas `objectKey: 'countries'` map
 * with a mount-triggered entrance, so the spec can check the views path ends
 * its entrance on each region's own fill.
 */

import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { GeoMap } from '@opendata-ai/openchart-react';
import type { GeoMapMarkEvent } from '@opendata-ai/openchart-vanilla';
import worldTopo from 'world-atlas/countries-110m.json';
import './testing.css';

declare global {
  interface Window {
    __mapClicks?: string[];
  }
}

const twoRegionSpec = {
  type: 'map',
  animation: false,
  data: [
    { id: 'A', v: 1 },
    { id: 'B', v: 2 },
  ],
  geo: {
    objectKey: 'places',
    projection: 'equalEarth',
    features: {
      type: 'Topology',
      objects: {
        places: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'Polygon', id: 'A', properties: { name: 'A' }, arcs: [[0]] },
            { type: 'Polygon', id: 'B', properties: { name: 'B' }, arcs: [[1]] },
          ],
        },
      },
      arcs: [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 10],
          [0, 0],
        ],
        [
          [20, 0],
          [30, 0],
          [30, 10],
          [20, 10],
          [20, 0],
        ],
      ],
    },
  },
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'v', type: 'quantitative' },
  },
} as unknown as GeoMapSpec;

const worldViewsSpec = {
  type: 'map',
  geo: { features: worldTopo, projection: 'equalEarth', objectKey: 'countries' },
  data: [
    { id: '840', v: 1 },
    { id: '124', v: 2 },
    { id: '076', v: 3 },
  ],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'v', type: 'quantitative' },
  },
  animation: { enter: { trigger: 'mount' } },
} as unknown as GeoMapSpec;

function recordClick(event: GeoMapMarkEvent): void {
  window.__mapClicks ??= [];
  window.__mapClicks.push(String(event.id));
}

export default { title: 'Testing / Map Region Click' };

export const TwoRegions = () => (
  <div data-testid="map-region-click" style={{ width: 480, height: 320 }}>
    <GeoMap spec={twoRegionSpec} onMarkClick={recordClick} />
  </div>
);

export const WorldViewsEntrance = () => (
  <div data-testid="map-views-entrance" style={{ width: 600, height: 400 }}>
    <GeoMap spec={worldViewsSpec} />
  </div>
);

/**
 * Shared harness for the flow line update transition suites: planar and
 * great-circle map specs, line lookups by key, and a manual frame clock with
 * mounted maps that are destroyed after each case.
 */

import type {
  AnimationSpec,
  GeoMapLayout,
  GeoMapLineMark,
  GeoMapSpec,
} from '@opendata-ai/openchart-core';
import { vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { type FrameClock, installFrameClock } from '../__test-fixtures__/graph-frame-clock';
import type { CubicPoints } from '../map-line-transition';
import { createGeoMap, type GeoMapInstance } from '../map-mount';

export const SVG_NS = 'http://www.w3.org/2000/svg';
export const SIZE = { width: 600, height: 400 };
export const MOTION: AnimationSpec = { enter: false, update: { duration: 400 } };

export function square(id: string, x: number, y = 0): GeoJSON.Feature {
  return {
    type: 'Feature',
    id,
    properties: { name: id },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x, y],
          [x, y + 10],
          [x + 10, y + 10],
          [x + 10, y],
          [x, y],
        ],
      ],
    },
  };
}

export const PLANAR_FEATURES: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [square('A', 0, 0), square('B', 40, 0), square('C', 80, 0), square('D', 40, 30)],
};

export const WORLD_FEATURES: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'W',
      properties: { name: 'West' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-125, 30],
            [-115, 30],
            [-115, 42],
            [-125, 42],
            [-125, 30],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'E',
      properties: { name: 'East' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-80, 30],
            [-70, 30],
            [-70, 42],
            [-80, 42],
            [-80, 30],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'S',
      properties: { name: 'South' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-100, 20],
            [-90, 20],
            [-90, 30],
            [-100, 30],
            [-100, 20],
          ],
        ],
      },
    },
  ],
};

export type FlowRow = {
  id: string;
  from: string;
  to: string;
  volume: number;
  group?: string;
};

export function planarFlowSpec(
  rows: FlowRow[],
  opts?: {
    curve?: 'arc' | 'straight';
    arrow?: boolean;
    animation?: AnimationSpec;
    color?: NonNullable<GeoMapSpec['lines']>['color'];
    bundle?: boolean;
  },
): GeoMapSpec {
  return {
    type: 'map',
    animation: opts?.animation ?? MOTION,
    geo: { features: PLANAR_FEATURES, projection: 'identity' },
    data: [
      { id: 'A', value: 1 },
      { id: 'B', value: 2 },
      { id: 'C', value: 3 },
      { id: 'D', value: 4 },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
    lines: {
      data: rows,
      key: { field: 'id', type: 'nominal' },
      feature: { field: 'from', type: 'nominal' },
      feature2: { field: 'to', type: 'nominal' },
      size: {
        field: 'volume',
        type: 'quantitative',
        scale: { domain: [0, 100], range: [2, 12] },
      },
      ...(opts?.color ? { color: opts.color } : {}),
      curve: opts?.curve ?? 'arc',
      arrow: opts?.arrow ?? true,
      ...(opts?.bundle ? { bundle: true } : {}),
    },
    legend: { show: false },
    watermark: false,
  };
}

export function greatCircleSpec(
  rows: Array<{ id: string; from: string; to: string; volume: number }>,
  animation: AnimationSpec = MOTION,
): GeoMapSpec {
  return {
    type: 'map',
    animation,
    geo: { features: WORLD_FEATURES, projection: 'mercator' },
    data: [
      { id: 'W', value: 1 },
      { id: 'E', value: 2 },
      { id: 'S', value: 3 },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
    lines: {
      data: rows,
      key: { field: 'id', type: 'nominal' },
      feature: { field: 'from', type: 'nominal' },
      feature2: { field: 'to', type: 'nominal' },
      size: {
        field: 'volume',
        type: 'quantitative',
        scale: { domain: [0, 100], range: [2, 10] },
      },
      curve: 'great-circle',
      arrow: true,
    },
    legend: { show: false },
    watermark: false,
  };
}

export function lerpCubic(a: CubicPoints, b: CubicPoints, p: number): CubicPoints {
  return [0, 1, 2, 3].map((i) => ({
    x: a[i].x + (b[i].x - a[i].x) * p,
    y: a[i].y + (b[i].y - a[i].y) * p,
  })) as CubicPoints;
}

export function findLineGroup(root: ParentNode, key: string): Element | null {
  for (const el of root.querySelectorAll('.oc-map-line')) {
    if (el.classList.contains('oc-ghost')) continue;
    if (el.getAttribute('data-line-key') === key) return el;
  }
  return null;
}

export function findLineCasing(root: ParentNode, key: string): Element | null {
  for (const el of root.querySelectorAll('.oc-map-line-casing')) {
    if (el.getAttribute('data-line-key') === key) return el;
  }
  return null;
}

export function markByKey(layout: GeoMapLayout, key: string): GeoMapLineMark {
  const mark = layout.lineMarks.find((m) => m.key === key);
  if (!mark) throw new Error(`Expected line mark "${key}"`);
  return mark;
}

export const GHOST_CASING = '.oc-map-line-casing.oc-ghost';

export let clock: FrameClock;
export const instances: GeoMapInstance[] = [];

export function mount(s: GeoMapSpec): { container: HTMLElement; chart: GeoMapInstance } {
  const container = createContainer(SIZE.width, SIZE.height);
  const chart = createGeoMap(container, s, { autoResize: false });
  instances.push(chart);
  return { container, chart };
}

/** Install the manual frame clock every case drives. */
export function installMapLineClock(): void {
  clock = installFrameClock();
}

/** Destroy the maps a case mounted and restore the clock, globals and document. */
export function releaseMapLines(): void {
  for (const chart of instances.splice(0)) chart.destroy();
  clock.restore();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
}

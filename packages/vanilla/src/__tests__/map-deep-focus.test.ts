import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { createAutoHeightContainer, createContainer } from '../__test-fixtures__/dom';
import { installFrameClock } from '../__test-fixtures__/graph-frame-clock';
import { createGeoMap } from '../map-mount';
import { renderStaticSVG } from '../static';

const square = (id: string, x: number, y: number, size: number) => ({
  type: 'Feature',
  id,
  properties: { name: id },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [x, y],
        [x + size, y],
        [x + size, y + size],
        [x, y + size],
        [x, y],
      ],
    ],
  },
});
function spec(limit?: number, detail = true): GeoMapSpec {
  const city = square('city', 150, 100, 1);
  return {
    type: 'map',
    animation: false,
    watermark: false,
    geo: {
      projection: 'identity',
      zoom: limit ? { maxZoom: limit, controls: false } : false,
      features: { type: 'FeatureCollection', features: [square('country', 0, 0, 500), city] },
      ...(detail
        ? {
            sourcePlane: 'test',
            detailLayers: [{ id: 'streets', features: city, sourcePlane: 'test', minZoom: 70 }],
          }
        : {}),
      focus: { features: 'city', padding: 0 },
    },
    data: [
      { id: 'country', v: 1 },
      { id: 'city', v: 2 },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'v', type: 'quantitative' },
    },
    legend: { show: false },
  };
}
it.each([
  false,
  true,
])('fits tiny features up to the requested limit in live and static maps (detail %s)', (detail) => {
  const clock = installFrameClock();
  const host = createContainer(640, 480);
  const instance = createGeoMap(host, spec(undefined, detail));
  try {
    expect(instance.getCamera().k).toBeCloseTo(40);
    const input = spec(250, detail);
    const svg = new DOMParser().parseFromString(
      renderStaticSVG(input, { width: 640, height: 480 }),
      'image/svg+xml',
    );
    expect(svg.querySelector('[data-oc-map-camera]')?.getAttribute('transform')).toContain(
      'scale(250)',
    );
    if (detail)
      expect(
        svg.querySelector('[data-geo-layer-id="streets"]')?.getAttribute('display'),
      ).toBeNull();
    instance.update(input);
    clock.pump(0);
    clock.pump(1500);
    expect(instance.getCamera().k).toBeCloseTo(250);
    instance.resize();
    expect(instance.getCamera().k).toBeCloseTo(250);
    expect(host.querySelector('[data-oc-map-camera]')?.getAttribute('transform')).toContain(
      'scale(250)',
    );
  } finally {
    instance.destroy();
    host.remove();
    clock.restore();
  }
});
it('keeps the city in view through a deep zoom and its reversal', () => {
  const clock = installFrameClock();
  const host = createContainer(640, 480);
  const city = spec(250);
  const world = { ...city, geo: { ...city.geo, focus: null } };
  const instance = createGeoMap(host, world);
  try {
    const { mapSize, features } = instance.layout;
    const { bounds } = features.find(({ id }) => id === 'city')!;
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    const check = () => {
      const { cx, cy, k } = instance.getCamera();
      expect(Math.abs(x - cx) * k).toBeLessThan(mapSize.width / 2);
      expect(Math.abs(y - cy) * k).toBeLessThan(mapSize.height / 2);
    };
    function remeasure() {
      const before = instance.getCamera();
      expect(before.k).toBeGreaterThan(1);
      expect(before.k).toBeLessThan(250);
      instance.resize();
      expect(instance.getCamera()).toEqual(before);
    }
    instance.update(city);
    for (let t = 0; t <= 1600; t += 32) {
      clock.pump(t);
      if (t === 160 || t === 1760) remeasure();
      check();
    }
    expect(instance.getCamera().k).toBeCloseTo(250);
    instance.update(world);
    for (let t = 1600; t <= 3200; t += 32) {
      clock.pump(t);
      if (t === 160 || t === 1760) remeasure();
      check();
    }
    expect(instance.getCamera().k).toBeCloseTo(1);
  } finally {
    instance.destroy();
    host.remove();
    clock.restore();
  }
});

it('finishes returning to the world if the viewport changes during the flight', () => {
  const clock = installFrameClock();
  let width = 640;
  const host = createAutoHeightContainer(() => width);
  const city = spec(250);
  const instance = createGeoMap(host, city);
  try {
    instance.update({ ...city, geo: { ...city.geo, focus: null } });
    clock.pump(330);
    expect(instance.getCamera().k).toBeGreaterThan(1);
    expect(instance.getCamera().k).toBeLessThan(250);
    width = 360;
    instance.resize();
    clock.pump(1800);
    const frame = instance.layout.mapSize;
    expect(instance.getCamera()).toEqual({ cx: frame.width / 2, cy: frame.height / 2, k: 1 });
    expect(host.querySelector('[data-oc-map-camera]')!.hasAttribute('transform')).toBe(false);
  } finally {
    instance.destroy();
    host.remove();
    clock.restore();
  }
});

import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createGeoMap } from '../map-mount';

// #202's repro: a 4x2 grid of districts that fills the drawing, one sized point each.
const names: string[] = [];
const features: GeoJSON.Feature[] = [];
for (let row = 0; row < 2; row++)
  for (let column = 0; column < 4; column++) {
    const name = `District ${names.length + 1}`;
    const x = -109 + column * 1.75;
    const y = 37 + row * 2;
    names.push(name);
    features.push({
      type: 'Feature',
      id: name,
      properties: { name },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [x, y],
            [x + 1.75, y],
            [x + 1.75, y + 2],
            [x, y + 2],
            [x, y],
          ],
        ],
      },
    });
  }

const spec = {
  type: 'map' as const,
  data: [],
  geo: {
    features: { type: 'FeatureCollection' as const, features },
    projection: 'mercator' as const,
  },
  encoding: {},
  points: {
    data: names.map((name, i) => ({ name, value: i + 1 })),
    feature: { field: 'name', type: 'nominal' as const },
    size: { field: 'value', type: 'quantitative' as const },
  },
};

const backdrops = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('rect'))
    .map((rect) => rect.getAttribute('fill') ?? '')
    .filter((fill) => fill.startsWith('rgba('));

describe('size key backdrop over marks (#202)', () => {
  let destroy: (() => void) | undefined;
  afterEach(() => destroy?.());

  it('backs a key that covers regions with a near-opaque panel', () => {
    const container = createContainer(320, 192);
    destroy = createGeoMap(container, spec, { autoResize: false }).destroy;
    expect(backdrops(container)).toContain('rgba(255,255,255,0.8)');
  });

  it('keeps the light scrim where a corner is clear', () => {
    const container = createContainer(480, 288);
    destroy = createGeoMap(container, spec, { autoResize: false }).destroy;
    expect(backdrops(container)).toContain('rgba(255,255,255,0.5)');
    expect(backdrops(container)).not.toContain('rgba(255,255,255,0.8)');
  });
});

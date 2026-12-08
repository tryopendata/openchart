import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import {
  colorRegions,
  expectedRampColor,
  MAP_OPTIONS,
  rgbColor,
} from '../../../engine/src/geo/__tests__/fixtures/color-regions';
import { renderStaticSVG } from '../static';

it('exports a deterministic gradient key and feature paths painted by the same ramp', () => {
  const spec = colorRegions({ type: 'log' }, [1, 10, 1000]);
  const layout = compileGeoMap(spec, MAP_OPTIONS);
  const svg = renderStaticSVG(spec, MAP_OPTIONS);
  expect(svg).toBe(renderStaticSVG(spec, MAP_OPTIONS));
  expect(svg).not.toContain('NaN');
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');

  const barFill = doc.querySelector('rect.oc-legend-gradient-bar')?.getAttribute('fill');
  const gradientId = barFill?.match(/^url\(#(.+)\)$/)?.[1];
  const gradient = gradientId ? doc.getElementById(gradientId) : null;
  expect(gradient?.localName.toLowerCase()).toBe('lineargradient');
  const stops = Array.from(gradient?.querySelectorAll('stop') ?? [], (stop) => ({
    offset: stop.getAttribute('offset'),
    color: stop.getAttribute('stop-color'),
  }));
  expect(stops).toEqual(
    layout.continuousLegend?.colorStops.map(({ offset, color }) => ({
      offset: `${offset * 100}%`,
      color,
    })),
  );
  expect(stops.map(({ offset, color }) => [offset, color && rgbColor(color)])).toEqual([
    ['0%', expectedRampColor(0)],
    ['50%', expectedRampColor(0.5)],
    ['100%', expectedRampColor(1)],
  ]);

  const paths = Array.from(doc.querySelectorAll('path[data-feature-id]'), (path) => ({
    id: path.getAttribute('data-feature-id'),
    fill: path.getAttribute('fill'),
    bin: path.getAttribute('data-bin-index'),
  }));
  expect(paths.map(({ id, fill }) => [id, fill])).toEqual(
    layout.features.map(({ id, fill }) => [String(id), fill]),
  );
  expect(paths.map(({ id, fill, bin }) => [id, fill && rgbColor(fill), bin])).toEqual([
    ['FR', expectedRampColor(0), null],
    ['DE', expectedRampColor(1 / 3), null],
    ['PL', expectedRampColor(1), null],
  ]);
});

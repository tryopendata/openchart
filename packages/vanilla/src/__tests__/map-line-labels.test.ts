import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { geoLabelSpec } from '../__test-fixtures__/geo-label-spec';
import { renderStaticSVG } from '../static';

it('exports flow text in the SVG label overlay and Map places description', () => {
  const spec: GeoMapSpec = {
    ...geoLabelSpec,
    data: [],
    encoding: {},
    callouts: [],
    lines: {
      data: [{ x: 10, y: 50, endX: 60, endY: 50, count: 82481 }],
      longitude: { field: 'x', type: 'quantitative' },
      latitude: { field: 'y', type: 'quantitative' },
      longitude2: { field: 'endX', type: 'quantitative' },
      latitude2: { field: 'endY', type: 'quantitative' },
      text: { field: 'count', type: 'quantitative', format: ',' },
      arrow: true,
    },
  };
  const svg = new DOMParser().parseFromString(
    renderStaticSVG(spec, { width: 680, height: 420 }),
    'image/svg+xml',
  );
  expect(
    Array.from(svg.querySelectorAll('[data-geo-label-id] text'), (text) => text.textContent),
  ).toEqual(['82,481']);
  expect(Array.from(svg.querySelectorAll('.oc-map-labels line'), (line) => line.outerHTML)).toEqual(
    [],
  );
  expect(svg.querySelector('desc[data-geo-label-inventory]')?.textContent).toContain('82,481');
});

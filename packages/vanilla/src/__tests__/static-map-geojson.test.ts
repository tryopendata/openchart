import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import {
  boxFeature,
  collection,
  STATES,
} from '../../../engine/src/geo/__tests__/fixtures/geojson-regions';
import { renderStaticSVG } from '../static';

it('renders the same finite SVG with a path for each GeoJSON region on repeated renders', () => {
  const spec: GeoMapSpec = {
    type: 'map',
    geo: {
      features: collection(...STATES.map((box) => boxFeature(box, true))),
      projection: 'mercator',
    },
    data: STATES.map(({ id }, index) => ({ id, value: index + 1 })),
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
  };
  const options = { width: 600, height: 400 };

  const svg = renderStaticSVG(spec, options);
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const features = [...document.querySelectorAll('path.oc-map-feature')].map((path) => ({
    id: path.getAttribute('data-feature-id'),
    d: path.getAttribute('d'),
  }));

  expect(features).toEqual(STATES.map(({ id }) => ({ id, d: expect.stringMatching(/^M.+Z$/) })));
  expect(svg).not.toMatch(/NaN|Infinity/);
  expect(renderStaticSVG(spec, options)).toBe(svg);
});

import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import states from 'us-atlas/states-10m.json';
import { expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createGeoMap } from '../map-mount';
import { renderStaticSVG } from '../static';

it('names partial coverage and color intervals in both live and static map graphics', () => {
  const spec: GeoMapSpec = {
    type: 'map',
    animation: false,
    geo: { features: states, objectKey: 'states', projection: 'albersUsa' },
    data: [
      { id: '06', value: 0 },
      { id: '48', value: 2 },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
  };
  const size = { width: 768, height: 480 };
  const host = createContainer(size.width, size.height);
  const map = createGeoMap(host, spec, { autoResize: false });
  try {
    const svg = new DOMParser().parseFromString(renderStaticSVG(spec, size), 'image/svg+xml');
    const name =
      'Map showing 51 regions. 2 have quantitative data. Color ranges: Less than 0.50; 0.50 inclusive to 1 exclusive; 1 inclusive to 1.50 exclusive; 1.50 or greater.';
    expect(
      [host, svg].map((root) =>
        root.querySelector('.oc-graphic[role="img"]')?.getAttribute('aria-label'),
      ),
    ).toEqual([name, name]);
    map.update({ ...spec, a11y: { description: 'States reporting visits' } });
    expect(host.querySelector('.oc-graphic')?.getAttribute('aria-label')).toBe(
      'States reporting visits',
    );
  } finally {
    map.destroy();
    host.remove();
  }
});

import { expect, it } from 'vitest';
import { type MapTopologyOptions, toMapTopology } from '../index';

it('converts GeoJSON with idField through the package barrel', () => {
  const options: MapTopologyOptions = { idField: 'code' };
  expect(
    toMapTopology(
      {
        type: 'Feature',
        properties: { code: 'a' },
        geometry: { type: 'Point', coordinates: [2, 3] },
      },
      options,
    ),
  ).toEqual({
    type: 'Topology',
    bbox: [2, 3, 2, 3],
    objects: {
      features: {
        type: 'GeometryCollection',
        geometries: [{ type: 'Point', id: 'a', properties: { code: 'a' }, coordinates: [2, 3] }],
      },
    },
    arcs: [],
  });
});

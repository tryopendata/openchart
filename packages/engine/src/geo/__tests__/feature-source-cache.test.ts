import { topology } from 'topojson-server';
import { expect, it, vi } from 'vitest';
import { compileGeoMap } from '../../compile';
import { toMapTopology } from '../../index';
import { boxFeature, collection } from './fixtures/geojson-regions';
import { FRANCE, GERMANY } from './fixtures/region-topologies';

vi.mock('topojson-server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('topojson-server')>();
  return { ...actual, topology: vi.fn(actual.topology) };
});

it('converts a GeoJSON source once across recompiles and a direct conversion', () => {
  const features = collection(boxFeature(FRANCE, true), boxFeature(GERMANY));
  const spec = {
    type: 'map' as const,
    geo: { features, projection: 'mercator' as const },
    data: [{ id: 'FR', value: 1 }],
    encoding: {
      key: { field: 'id', type: 'nominal' as const },
      color: { field: 'value', type: 'quantitative' as const },
    },
  };
  const size = { width: 400, height: 300 };

  const first = compileGeoMap(spec, size);
  const second = compileGeoMap(spec, size);
  toMapTopology(features);

  expect(second.features.map(({ path }) => path)).toEqual(first.features.map(({ path }) => path));
  expect(vi.mocked(topology)).toHaveBeenCalledTimes(1);
});

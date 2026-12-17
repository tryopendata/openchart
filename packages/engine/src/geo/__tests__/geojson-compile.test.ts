import type { GeoMapGeo, GeoMapLayout, GeoMapSpec } from '@opendata-ai/openchart-core';
import { topology } from 'topojson-server';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { toMapTopology } from '../../index';
import { resolveDefaultProjection } from '../projections';
import {
  boxFeature,
  collection,
  nonRegionFeatures,
  PREPROJECTED,
  STATES,
} from './fixtures/geojson-regions';
import {
  CALIFORNIA,
  EUROPE_TOPO,
  FRANCE,
  GERMANY,
  NEW_YORK,
  POLAND,
  pathNumbers,
  regionTopology,
  TEXAS,
} from './fixtures/region-topologies';

const SIZE = { width: 600, height: 400 };

function specFor(features: unknown, geo: Partial<GeoMapGeo> = {}): GeoMapSpec {
  return {
    type: 'map',
    geo: { features, projection: 'mercator', ...geo },
    data: STATES.map(({ id }, i) => ({ id, value: i + 1 })),
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
    legend: { show: false },
  };
}

const marks = ({ features }: Pick<GeoMapLayout, 'features'>) =>
  features.map(({ id, path }) => ({ id, path }));

function expectPathsClose(actual: string, expected: string) {
  const numbers = /-?\d+(\.\d+)?(e-?\d+)?/gi;
  expect(actual.replace(numbers, '#')).toBe(expected.replace(numbers, '#'));
  const coordinates = pathNumbers(actual);
  const reference = pathNumbers(expected);
  for (const [index, value] of coordinates.entries()) {
    expect(Math.abs(value - reference[index])).toBeLessThanOrEqual(1e-6);
  }
}

const windingWarnings = (layout: GeoMapLayout) =>
  layout.warnings.filter(({ code }) => code === 'WINDING_REPAIRED' || code === 'INVERTED_WINDING');

describe('compiling GeoJSON map boundaries', () => {
  it('matches all feature paths and both border meshes for the same three states in TopoJSON', () => {
    const geojson = collection(...STATES.map((box) => boxFeature(box)));
    const topojson = topology({ states: geojson });
    const actual = compileGeoMap(specFor(geojson), SIZE);
    const expected = compileGeoMap(specFor(topojson), SIZE);

    expect(actual.features.map(({ id }) => id)).toEqual(STATES.map(({ id }) => id));
    expect(actual.features.map(({ id }) => id)).toEqual(expected.features.map(({ id }) => id));
    for (const [index, { path }] of actual.features.entries()) {
      expect(path).toMatch(/^M.+Z$/);
      expectPathsClose(path, expected.features[index].path);
    }
    for (const key of ['interiorPath', 'outlinePath'] as const) {
      expect(expected.borders[key]).toMatch(/^M.+L/);
      expectPathsClose(actual.borders[key], expected.borders[key]);
    }
  });

  it('joins on the named property when present and on the feature id otherwise', () => {
    const colorado = { ...boxFeature(STATES[0]), id: 'state-08', properties: { code: 'CO' } };
    const kansas = boxFeature(STATES[1]);
    const layout = compileGeoMap(specFor(collection(colorado, kansas), { idField: 'code' }), SIZE);

    expect(layout.features.map(({ id, data }) => ({ id, data }))).toEqual([
      { id: 'state-08', data: { id: 'CO', value: 1 } },
      { id: 'KS', data: { id: 'KS', value: 2 } },
    ]);
  });

  it('draws repaired exterior rings inside the frame and reports the repair only in dev mode', () => {
    const source = collection(boxFeature(STATES[0], true), boxFeature(STATES[2]));
    const spec = specFor(source);
    const reference = compileGeoMap(specFor(regionTopology([STATES[0], STATES[2]])), SIZE);
    const production = compileGeoMap(spec, SIZE);
    const dev = compileGeoMap(spec, { ...SIZE, dev: true });

    expect(marks(production)).toEqual(marks(reference));
    expect(marks(dev)).toEqual(marks(reference));
    expect(dev.features.map(({ id }) => id)).toEqual([STATES[0].id, STATES[2].id]);
    for (const { path, bounds } of dev.features) {
      expect(path).toMatch(/^M[-\d.,LZ]+Z$/);
      expect(pathNumbers(path).every(Number.isFinite)).toBe(true);
      expect(bounds.x).toBeGreaterThanOrEqual(-0.5);
      expect(bounds.y).toBeGreaterThanOrEqual(-0.5);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(dev.area.width + 0.5);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(dev.area.height + 0.5);
    }
    expect(windingWarnings(production)).toEqual([]);
    expect(windingWarnings(dev)).toEqual([
      expect.objectContaining({
        code: 'WINDING_REPAIRED',
        message: expect.stringMatching(/\bCO\b/),
      }),
    ]);
  });

  it('reports the total repaired count and names at most five repaired features', () => {
    const ids = ['region-a', 'region-b', 'region-c', 'region-d', 'region-e', 'region-f'];
    const source = collection(
      ...ids.map((id, i) =>
        boxFeature(
          { id, name: 'District', west: i * 3, east: i * 3 + 2, south: 40, north: 42 },
          true,
        ),
      ),
    );
    const warnings = windingWarnings(compileGeoMap(specFor(source), { ...SIZE, dev: true }));
    expect(warnings.map(({ code }) => code)).toEqual(['WINDING_REPAIRED']);
    const { message } = warnings[0];
    expect(message).toMatch(/\b6\b/);
    const named = ids.filter((id) => message.includes(id));
    expect(named.length).toBeGreaterThan(0);
    expect(named.length).toBeLessThanOrEqual(5);
  });

  it('keeps the inverted winding warning and the unrepaired path when rewind is disabled', () => {
    const geojson = collection(boxFeature(STATES[0], true));
    const unrepaired = topology({ states: geojson });
    const options = { ...SIZE, dev: true };
    const layout = compileGeoMap(specFor(geojson, { rewind: false }), options);
    const reference = compileGeoMap(specFor(unrepaired, { rewind: false }), options);
    const repaired = compileGeoMap(specFor(geojson), options);

    expect(windingWarnings(layout).map(({ code }) => code)).toEqual(['INVERTED_WINDING']);
    expect(marks(layout)).toEqual(marks(reference));
    expect(marks(layout)).not.toEqual(marks(repaired));
  });

  it.each([
    [
      'European',
      collection(boxFeature(FRANCE, true), boxFeature(GERMANY), boxFeature(POLAND)),
      'conicEqualArea',
    ],
    [
      'United States',
      collection(boxFeature(CALIFORNIA), boxFeature(TEXAS), boxFeature(NEW_YORK)),
      'albersUsa',
    ],
  ])('infers a %s GeoJSON projection from coordinates without a bbox', (_region, source, projection) => {
    expect(resolveDefaultProjection(source)).toBe(projection);
  });

  it('infers the source plane from a GeoJSON bbox', () => {
    const source = { ...boxFeature(PREPROJECTED), bbox: [210, 30, 220, 40] };
    expect(resolveDefaultProjection(source)).toBe('identity');
  });

  it('validates a geographic coordinate callout on a GeoJSON map', () => {
    const spec: GeoMapSpec = {
      ...specFor(collection(boxFeature(STATES[0]))),
      callouts: [
        {
          id: 'capital',
          anchor: { kind: 'coordinate', space: 'geographic', x: -105, y: 39 },
          text: 'Capital',
        },
      ],
    };
    const errors: ValidationError[] = [];
    validateGeoMapSpec({ ...spec }, errors);
    expect(errors).toEqual([]);
  });

  it('validates an inferred source-space callout on preprojected GeoJSON without a bbox', () => {
    const spec: GeoMapSpec = {
      ...specFor(boxFeature(PREPROJECTED), { projection: undefined }),
      callouts: [
        {
          id: 'town',
          anchor: { kind: 'coordinate', space: 'source', x: 215, y: 35 },
          text: 'Town',
        },
      ],
    };
    const errors: ValidationError[] = [];
    validateGeoMapSpec({ ...spec }, errors);
    expect(errors).toEqual([]);
  });

  it('uses repaired source geometry when fitting and drawing a GeoJSON inset', () => {
    const island = { ...STATES[2], west: -93 };
    const geo: Partial<GeoMapGeo> = {
      insets: [
        {
          id: 'inset',
          label: 'Missouri',
          featureIds: ['MO'],
          placement: 'bottom-left',
          width: 160,
        },
      ],
    };
    const geojson = collection(
      boxFeature(STATES[0]),
      boxFeature(STATES[1]),
      boxFeature(island, true),
    );
    const layout = compileGeoMap(specFor(geojson, geo), SIZE);
    const reference = compileGeoMap(
      specFor(
        topology({
          states: collection(boxFeature(STATES[0]), boxFeature(STATES[1]), boxFeature(island)),
        }),
        geo,
      ),
      SIZE,
    );

    expect(
      layout.views?.map(({ viewId, features }) => [viewId, features.map(({ id }) => id)]),
    ).toEqual([
      ['root', ['CO', 'KS']],
      ['inset', ['MO']],
    ]);
    expect(layout.views?.[1].features[0].path).toMatch(/^M.+Z$/);
    expect(layout.views?.map(marks)).toEqual(reference.views?.map(marks));
  });

  it('fits against repaired rings in a separately named TopoJSON object', () => {
    const regions = collection(boxFeature(FRANCE), boxFeature(GERMANY));
    const geo = { objectKey: 'regions', fitObjectKey: 'extent' };
    const build = (reverse: boolean) =>
      topology({ regions, extent: boxFeature({ ...FRANCE, east: 20, north: 58 }, reverse) });
    const actual = compileGeoMap(specFor(build(true), geo), SIZE);
    const reference = compileGeoMap(specFor(build(false), geo), SIZE);
    expect(actual.features.map(({ id }) => id)).toEqual(['FR', 'DE']);
    expect(marks(actual)).toEqual(marks(reference));
  });

  it('draws a wrong-way GeoJSON detail layer the same as the right-way one', () => {
    const paths = (reverse: boolean) =>
      compileGeoMap(
        specFor(EUROPE_TOPO, {
          detailLayers: [{ id: 'detail', features: boxFeature(FRANCE, reverse), minZoom: 2 }],
        }),
        SIZE,
      ).views?.find(({ viewId }) => viewId === 'root')?.detailLayers[0].paths;

    const reference = paths(false);
    expect(reference).toEqual([expect.stringMatching(/^M.+Z$/)]);
    expect(paths(true)).toEqual(reference);
  });

  it('keeps non-region features out of the region marks', () => {
    const layout = compileGeoMap(
      specFor(collection(...nonRegionFeatures(), boxFeature(STATES[0]))),
      SIZE,
    );
    const reference = compileGeoMap(specFor(regionTopology([STATES[0]])), SIZE);

    expect(marks(layout)).toEqual(marks(reference));
  });

  it('draws identical paths on recompilation and reuses the public topology conversion', () => {
    const spec = specFor(collection(boxFeature(STATES[0], true), boxFeature(STATES[2])));
    const first = compileGeoMap(spec, SIZE);
    const firstTopology = toMapTopology(spec.geo.features);
    const second = compileGeoMap(spec, SIZE);

    expect(first.features.map(({ id }) => id)).toEqual(['CO', 'MO']);
    expect(marks(second)).toEqual(marks(first));
    expect(second.borders).toEqual(first.borders);
    expect(toMapTopology(spec.geo.features)).toBe(firstTopology);
  });

  it('keeps the authored primary and detail GeoJSON and the rest of the spec intact', () => {
    const spec = specFor(collection(boxFeature(FRANCE, true), boxFeature(GERMANY)), {
      detailLayers: [{ id: 'detail', features: boxFeature(FRANCE, true), minZoom: 2 }],
    });
    const before = structuredClone(spec);

    compileGeoMap(spec, SIZE);
    expect(spec).toEqual(before);
  });
});

import type { GeoInset } from '@opendata-ai/openchart-core';
import states from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../compile-geo-map';

const OPTIONS = { width: 768, height: 480 };
const spec = {
  type: 'map',
  data: [
    { id: '06', value: 0 },
    { id: '48', value: 2 },
  ],
  geo: { features: states, objectKey: 'states', projection: 'albersUsa' },
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'value', type: 'quantitative' },
  },
};
const ranges =
  'Color ranges: Less than 0.50; 0.50 inclusive to 1 exclusive; 1 inclusive to 1.50 exclusive; 1.50 or greater.';
const partial = `Map showing 51 regions. 2 have quantitative data. ${ranges}`;
const withInset = (inset: Partial<GeoInset> & Pick<GeoInset, 'id' | 'label' | 'featureIds'>) => ({
  ...spec,
  geo: {
    ...spec.geo,
    insets: [{ placement: 'bottom-left', width: 160, projection: 'mercator', ...inset }],
  },
});
const altText = (map: unknown, options = OPTIONS) => compileGeoMap(map, options).a11y.altText;

describe('map alt text counts the regions it draws (#204)', () => {
  it('leaves out the territories albersUsa does not project', () => {
    const layout = compileGeoMap(spec, OPTIONS);
    expect(layout.features).toHaveLength(51);
    expect(layout.a11y.altText).toBe(partial);
  });

  it('counts a region drawn in the main map and an inset once', () => {
    const map = withInset({
      id: 'california',
      label: 'California',
      featureIds: ['06'],
      removeFromMain: false,
    });
    const layout = compileGeoMap(map, OPTIONS);
    expect(layout.views!.reduce((sum, view) => sum + view.features.length, 0)).toBe(52);
    expect(layout.a11y.altText).toBe(partial);
  });

  it('counts a territory an inset draws', () => {
    const map = withInset({ id: 'puerto-rico', label: 'Puerto Rico', featureIds: ['72'] });
    expect(altText({ ...map, data: [...spec.data, { id: '72', value: 1 }] })).toBe(
      `Map showing 52 regions. 3 have quantitative data. ${ranges}`,
    );
  });

  it('excludes unusable values, duplicate joins and unprojected data', () => {
    const map = {
      ...spec,
      data: [
        ...spec.data,
        { id: '06', value: 0 },
        { id: '72', value: 2 },
        { id: '01', value: null },
        { id: '02', value: 'bad' },
      ],
    };
    const layout = compileGeoMap(map, OPTIONS);
    expect(layout.features.filter((f) => !f.noData).map((f) => f.id)).toEqual(['48']);
    expect(layout.a11y.altText).toBe(
      'Map showing 51 regions. 1 has quantitative data. Color ranges: All finite values.',
    );
  });

  it('describes a map with no usable color values', () => {
    expect(altText({ ...spec, data: [{ id: '06', value: null }] })).toBe(
      'Map showing 51 regions. 0 have quantitative data.',
    );
  });

  it('distinguishes partial and complete category coverage', () => {
    const map = {
      ...spec,
      encoding: { ...spec.encoding, color: { field: 'value', type: 'nominal' } },
      data: [{ id: '48', value: 'Blue' }],
    };
    expect(altText(map)).toBe('Map showing 51 regions. 1 has categorical data.');
    const data = states.objects.states.geometries.map(({ id }) => ({ id, value: 'Blue' }));
    expect(altText({ ...map, data })).toBe('Map showing 51 regions with categorical data');
  });

  it('describes overlays independently of region color coverage', () => {
    const overlays = {
      points: { data: spec.data, feature: { field: 'id', type: 'nominal' } },
      lines: {
        data: [{ from: '06', to: '48' }],
        feature: { field: 'from', type: 'nominal' },
        feature2: { field: 'to', type: 'nominal' },
      },
    };
    expect(altText({ ...spec, ...overlays, encoding: {}, data: [] })).toBe(
      'Map showing 51 regions with 2 point markers and 1 flow line',
    );
    expect(altText({ ...spec, ...overlays })).toBe(
      `Map showing 51 regions with 2 point markers and 1 flow line. 2 have quantitative data. ${ranges}`,
    );
  });

  it('keeps an authored description as is', () => {
    expect(altText({ ...spec, a11y: { description: 'US states' } })).toBe('US states');
  });
});

describe('map alt text coverage edges (#212)', () => {
  const allStates = states.objects.states.geometries.map(({ id }) => ({ id, value: 1 }));

  const spec = {
    type: 'map',
    data: [{ id: '06', value: 1 }],
    geo: { features: states, objectKey: 'states', projection: 'albersUsa' },
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
  };

  it('keeps the full-coverage wording when every drawn region has color data', () => {
    expect(altText({ ...spec, data: allStates })).toBe(
      'Map showing 51 regions with quantitative data. Color ranges: All finite values.',
    );
  });

  it('counts an inset repeat of a region without data once and as uncovered', () => {
    const map = {
      ...spec,
      geo: {
        ...spec.geo,
        insets: [
          {
            id: 'texas',
            label: 'Texas',
            featureIds: ['48'],
            removeFromMain: false,
            placement: 'bottom-left',
            width: 160,
            projection: 'mercator',
          },
        ],
      },
    };
    expect(altText(map)).toBe(
      'Map showing 51 regions. 1 has quantitative data. Color ranges: All finite values.',
    );
  });

  it('leaves the frame-without-projection fallback as a bare region count', () => {
    expect(altText(spec, { width: 0, height: 0 })).toBe(
      'Map showing 56 regions with quantitative data',
    );
  });
});

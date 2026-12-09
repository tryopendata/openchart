import type { GeoInset } from '@opendata-ai/openchart-core';
import states from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../compile-geo-map';

const OPTIONS = { width: 768, height: 480 };
const spec = {
  type: 'map',
  data: [
    { id: '06', value: 1 },
    { id: '48', value: 2 },
  ],
  geo: { features: states, objectKey: 'states', projection: 'albersUsa' },
  encoding: { key: { field: 'id' }, color: { field: 'value', type: 'quantitative' } },
};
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
    expect(layout.a11y.altText).toMatch(/^Map showing 51 regions with quantitative data\./);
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
    expect(layout.a11y.altText).toMatch(/^Map showing 51 regions/);
  });

  it('counts a territory an inset draws', () => {
    expect(
      altText(withInset({ id: 'puerto-rico', label: 'Puerto Rico', featureIds: ['72'] })),
    ).toMatch(/^Map showing 52 regions/);
  });

  it('keeps an authored description as is', () => {
    expect(altText({ ...spec, a11y: { description: 'US states' } })).toBe('US states');
  });
});

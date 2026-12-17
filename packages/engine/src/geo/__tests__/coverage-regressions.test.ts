import states from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../compile-geo-map';

const OPTIONS = { width: 768, height: 480 };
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
const altText = (map: unknown, options: { width: number; height: number } = OPTIONS) =>
  compileGeoMap(map, options).a11y.altText;

describe('map alt text coverage edges (#212)', () => {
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

import atlas from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import { validateSpec } from '../../compiler/validate';
import { compileGeoMap } from '../compile-geo-map';

const OPTIONS = { width: 640, height: 420 };
const rows = [
  { city: 'Austin', kind: 'capital', Lat: 30.27, Lon: -97.74, pop: 960, growth: 2.1 },
  { city: 'Columbus', kind: 'capital', Lat: 39.96, Lon: -83, pop: 900, growth: 1.2 },
  { city: 'Seattle', kind: 'port', Lat: 47.61, Lon: -122.33, pop: 740, growth: 0.4 },
  { city: 'Miami', kind: 'port', Lat: 25.76, Lon: -80.19, pop: 440, growth: 3.3 },
];

type Points = Record<string, unknown>;

function bubbleMap(points: Points = {}, extra: Record<string, unknown> = {}) {
  return {
    type: 'map',
    geo: { features: atlas, objectKey: 'states', projection: 'albersUsa' },
    data: [],
    encoding: {},
    points: {
      data: rows,
      longitude: { field: 'Lon', type: 'quantitative' },
      latitude: { field: 'Lat', type: 'quantitative' },
      key: { field: 'city', type: 'nominal' },
      size: { field: 'pop', type: 'quantitative' },
      color: { field: 'growth', type: 'quantitative' },
      ...points,
    },
    ...extra,
  };
}

const hiddenColor = { color: { field: 'growth', type: 'quantitative', legend: null } };

describe('legend: null on a points channel hides only that key (#203)', () => {
  it('hides the point color key and keeps the size key and the colored marks', () => {
    const spec = bubbleMap(hiddenColor);
    expect(validateSpec(spec).errors).toEqual([]);
    const layout = compileGeoMap(spec, OPTIONS);
    expect(layout.pointSizeLegend).not.toBeNull();
    expect(layout.pointContinuousLegend).toBeNull();
    expect(layout.pointCategoricalLegend).toBeNull();
    expect(new Set(layout.pointMarks.map((mark) => mark.fill)).size).toBe(rows.length);
    expect(layout.pointMarks.map((mark) => mark.fill)).toEqual(
      compileGeoMap(bubbleMap(), OPTIONS).pointMarks.map((mark) => mark.fill),
    );
  });

  it('hides the size key and keeps the point color key', () => {
    const layout = compileGeoMap(
      bubbleMap({ size: { field: 'pop', type: 'quantitative', legend: null } }),
      OPTIONS,
    );
    expect(layout.pointSizeLegend).toBeNull();
    expect(layout.pointContinuousLegend).not.toBeNull();
  });

  it('keeps the shape key when the categorical color key is hidden', () => {
    const layout = compileGeoMap(
      bubbleMap({
        size: undefined,
        color: { field: 'growth', type: 'nominal', legend: null },
        shape: { field: 'kind', type: 'nominal' },
      }),
      OPTIONS,
    );
    expect(
      layout.pointCategoricalLegend?.entries.map(({ label, shape }) => [label, shape]),
    ).toEqual([
      ['capital', 'circle'],
      ['port', 'square'],
    ]);
  });

  it('draws no categorical key when a nominal color is hidden and there is no shape channel', () => {
    const layout = compileGeoMap(
      bubbleMap({ color: { field: 'kind', type: 'nominal', legend: null } }),
      OPTIONS,
    );
    expect(layout.pointCategoricalLegend).toBeNull();
    expect(new Set(layout.pointMarks.map((mark) => mark.fill)).size).toBe(2);
  });

  it('reserves no side width for a hidden color key', () => {
    const right = { legend: { position: 'right' } };
    const hidden = compileGeoMap(bubbleMap(hiddenColor, right), OPTIONS);
    const noColor = compileGeoMap(bubbleMap({ color: undefined }, right), OPTIONS);
    const shown = compileGeoMap(bubbleMap({}, right), OPTIONS);
    expect(hidden.area).toEqual(noColor.area);
    expect(shown.area.width).toBeLessThan(hidden.area.width);
  });

  it('leaves the hidden point color scale out of the alt text', () => {
    // Only a continuous point scale is described; the default quantile one is classed.
    const ramp = { field: 'growth', type: 'quantitative', scale: { type: 'linear' } };
    const shown = compileGeoMap(bubbleMap({ color: ramp }), OPTIONS).a11y.altText;
    const hidden = compileGeoMap(bubbleMap({ color: { ...ramp, legend: null } }), OPTIONS).a11y
      .altText;
    expect(shown).toContain('for points.');
    expect(hidden).not.toContain('for points.');
  });

  it('drops the active-value point key with the hidden color key', () => {
    const layout = compileGeoMap(
      bubbleMap(hiddenColor, { colorKey: { activeValue: true } }),
      OPTIONS,
    );
    expect(layout.colorKeys?.points).toBeUndefined();
    expect(
      compileGeoMap(bubbleMap({}, { colorKey: { activeValue: true } }), OPTIONS).colorKeys?.points,
    ).toBeDefined();
  });
});

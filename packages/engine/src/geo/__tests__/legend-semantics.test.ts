import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import { classIntervalText, mapLegendCaptionCandidate } from '../legend-semantics';
import {
  continuousKeyInk,
  expectDisjoint,
  expectInside,
  KEY_LAYOUT_SWEEP,
  sweepOptions,
} from './compile-geo-map.test-support';
import { boxFeature, collection } from './fixtures/geojson-regions';

describe('map class interval semantics', () => {
  const scale = { breaks: [0, 10], colors: ['a', 'b', 'c'], binIndex: () => 0, color: () => 'a' };
  it('describes the exact open and closed class edges from the fill descriptor', () => {
    expect(classIntervalText(scale, 0, String)).toBe('Less than 0');
    expect(classIntervalText(scale, 1, String)).toBe('0 inclusive to 10 exclusive');
    expect(classIntervalText(scale, 2, String)).toBe('10 or greater');
  });
});

describe('map key caption prototype', () => {
  it('reads supplied semantics without inventing units or replacing an explicit title', () => {
    expect(
      mapLegendCaptionCandidate(
        { field: 'change', type: 'quantitative' },
        { label: 'Rate change', unit: 'percentage points' },
      ),
    ).toEqual({ title: 'Rate change', unit: 'percentage points' });
    expect(
      mapLegendCaptionCandidate(
        { field: 'change', title: 'Authored title', type: 'quantitative' },
        { label: 'Rate change' },
      ),
    ).toEqual({ title: 'Authored title', unit: undefined });
    expect(mapLegendCaptionCandidate({ field: 'change', type: 'quantitative' })).toEqual({
      title: 'change',
      unit: undefined,
    });
  });
});

it('never labels a sequential or off-center class as neutral', async () => {
  const { mapNeutralClassContext } = await import('../legend-semantics');
  const scale = {
    breaks: [-2.5, 2.5],
    colors: ['red', '#f7f7f7', 'blue'],
    binIndex: () => 1,
    color: () => 'a',
  };
  expect(mapNeutralClassContext(scale, String, ['#f7f7f7'])).toEqual({
    index: 1,
    label: '0',
    caption: 'Near zero: -2.5 to <2.5',
  });
  expect(mapNeutralClassContext(scale, String, [])).toBeUndefined();
  expect(
    mapNeutralClassContext({ ...scale, binIndex: () => 0 }, String, ['#f7f7f7']),
  ).toBeUndefined();
});

describe('quantile map legend breaks (#271)', () => {
  const range = ['#eeeeee', '#cccccc', '#aaaaaa', '#888888', '#666666'];

  function quantiles(values: number[], format?: string) {
    const data = values.map((rate, i) => ({ place: String(i), rate }));
    const features = data.map(({ place }, i) =>
      boxFeature({ id: place, name: place, west: i, east: i + 1, south: 0, north: 1 }),
    );
    return {
      type: 'map',
      geo: { features: collection(...features), idField: 'id' },
      data,
      encoding: {
        key: { field: 'place', type: 'nominal' },
        color: { field: 'rate', type: 'quantitative', format, scale: { type: 'quantile', range } },
      },
    };
  }

  it('labels a single observation once and keeps all five classes', () => {
    const layout = compileGeoMap(quantiles([20.1]), { width: 768, height: 500 });
    const key = layout.continuousLegend!;
    expect(key.ticks.map(({ value, label }) => [value, label])).toEqual([[20.1, '20.10']]);
    expect(key.bins.map((bin) => bin.color)).toEqual(range);
    expect(layout.features.map((f) => [f.binIndex, f.fill])).toEqual([[4, range[4]]]);
  });

  it.each(KEY_LAYOUT_SWEEP)('keeps labels on their class edges at $width px, $fontSize px', ({
    width,
    fontSize,
  }) => {
    const layout = compileGeoMap(
      quantiles([0, 1, 2, 2, 4, 5]),
      sweepOptions(width, fontSize, () => {}),
    );
    const key = layout.continuousLegend!;
    expect(key.ticks.map((tick) => tick.label)).toEqual(['1', '2', '4']);
    expect(layout.features.map((f) => f.binIndex)).toEqual([0, 1, 3, 3, 4, 4]);
    for (const [i, bin] of key.bins.entries()) {
      expect(bin.x).toBeCloseTo(key.bar.x + (i * key.bar.width) / 5, 6);
      expect(bin.width).toBeCloseTo(key.bar.width / 5, 6);
    }
    expect(key.ticks.map((tick) => tick.x)).toEqual(
      [1, 3, 4].map((i) => expect.closeTo(key.bins[i].x, 6)),
    );
    const { text, swatches } = continuousKeyInk(key);
    expectInside([...text, ...swatches], key.bounds);
    expectDisjoint([...text, ...swatches]);
  });

  it.each([
    { values: [0, 1.1, 1.2, 1.3, 1.4, 2], format: '.0f', labels: ['1', '1', '1', '1'] },
    { values: [0, 10, 20, 30, 40, 50], format: undefined, labels: ['10', '20', '30', '40'] },
  ])('retains every distinct break for $values', ({ values, format, labels }) => {
    const layout = compileGeoMap(quantiles(values, format), { width: 768, height: 500 });
    const key = layout.continuousLegend!;
    expect(key.ticks.map(({ value, label, x }) => [value, label, x])).toEqual(
      labels.map((label, i) => [values[i + 1], label, expect.closeTo(key.bins[i + 1].x, 6)]),
    );
  });
});

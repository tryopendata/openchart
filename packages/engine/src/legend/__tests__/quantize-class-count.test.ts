import type { ChartLayout, GeoMapSpec, ScaleConfig } from '@opendata-ai/openchart-core';
import atlas from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { compileGeoMap } from '../../geo/compile-geo-map';

// #197's repro: four states valued over [1.8, 5.4].
const BLUES = [
  '#f7fbff',
  '#deebf7',
  '#c6dbef',
  '#9ecae1',
  '#6baed6',
  '#4292c6',
  '#2171b5',
  '#08519c',
  '#08306b',
];
const STATE_VALUES = [
  { id: '01', v: 1.8 },
  { id: '04', v: 3 },
  { id: '05', v: 4 },
  { id: '06', v: 5.4 },
];

function mapLegend(scale: ScaleConfig) {
  const spec: GeoMapSpec = {
    type: 'map',
    geo: { features: atlas as never, objectKey: 'states', projection: 'albersUsa' },
    data: STATE_VALUES,
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'v', type: 'quantitative', scale },
    },
  };
  const legend = compileGeoMap(spec, { width: 600, height: 400 }).continuousLegend;
  if (!legend) throw new Error('Expected the map to draw a continuous legend');
  return {
    breaks: legend.ticks.map(({ value }) => value),
    colors: legend.bins.map(({ color }) => color),
  };
}

function chartLegendBreaks(scale: ScaleConfig) {
  const layout: ChartLayout = compileChart(
    {
      mark: 'rect',
      data: [1, 4, 12, 25, 47, 68, 91].map((value, i) => ({ c: `c${i}`, value })),
      encoding: {
        x: { field: 'c', type: 'nominal' },
        y: { field: 'c', type: 'nominal' },
        color: { field: 'value', type: 'quantitative', scale },
      },
    },
    { width: 600, height: 400 },
  );
  if (layout.legend.type !== 'continuous') throw new Error('Expected a continuous chart legend');
  return {
    breaks: layout.legend.ticks.map(({ value }) => value),
    classes: layout.legend.bins.length,
  };
}

describe('quantize class count with an authored range', () => {
  it.each([4, 7, 9])('%i colors draw one class per color', (n) => {
    const range = BLUES.slice(0, n);
    expect(mapLegend({ type: 'quantize', range }).colors).toEqual(range);
  });

  it('falls back to equal intervals when the nice ladder misses the count', () => {
    expect(mapLegend({ type: 'quantize', range: BLUES }).breaks).toEqual([
      2.2, 2.6, 3, 3.4, 3.8, 4.2, 4.6, 5,
    ]);
  });

  it('keeps round breaks when they already give one class per color', () => {
    expect(mapLegend({ type: 'quantize', range: BLUES.slice(0, 5) }).breaks).toEqual([2, 3, 4, 5]);
  });

  it('splits an explicit domain, not the data extent', () => {
    expect(mapLegend({ type: 'quantize', range: BLUES.slice(0, 4), domain: [0, 10] })).toEqual({
      breaks: [2.5, 5, 7.5],
      colors: BLUES.slice(0, 4),
    });
  });
});

describe('quantize with nice: false', () => {
  it('splits the domain into equal intervals, one per authored color', () => {
    expect(mapLegend({ type: 'quantize', nice: false, range: BLUES.slice(0, 4) }).breaks).toEqual([
      2.7, 3.6, 4.5,
    ]);
  });

  it('uses the default five classes when no range is given', () => {
    expect(mapLegend({ type: 'quantize', nice: false }).breaks).toEqual([2.52, 3.24, 3.96, 4.68]);
  });
});

describe('classing without an authored range is unchanged', () => {
  // Values captured from the classing before #197.
  it('keeps nice breaks for a map scheme, which expands to a nine-stop range', () => {
    const legend = mapLegend({ type: 'quantize', scheme: 'blue' });
    expect({ breaks: legend.breaks, classes: legend.colors.length }).toEqual({
      breaks: [2, 3, 4, 5],
      classes: 5,
    });
  });

  it.each([
    ['default ramp', { type: 'quantize' }],
    ['named scheme', { type: 'quantize', scheme: 'blues' }],
  ] satisfies [string, ScaleConfig][])('keeps chart legend breaks for the %s', (_label, scale) => {
    expect(chartLegendBreaks(scale)).toEqual({ breaks: [20, 40, 60, 80], classes: 5 });
  });
});

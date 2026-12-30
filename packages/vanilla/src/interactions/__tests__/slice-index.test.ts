/** Finds the series nearest a point from layout data, without a painted chart (#265). */
import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { compileChart, compileLayer } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { createSliceIndex } from '../slice-index';

const size = { width: 600, height: 400 };

const trend = (mark: 'line' | 'area'): ChartSpec => ({
  mark,
  data: [
    { x: 1, y: 10, s: 'low' },
    { x: 2, y: 12, s: 'low' },
    { x: 1, y: 80, s: 'high' },
    { x: 2, y: 90, s: 'high' },
  ],
  encoding: {
    x: { field: 'x', type: 'quantitative' },
    y: { field: 'y', type: 'quantitative', ...(mark === 'area' ? { stack: null } : {}) },
    color: { field: 's', type: 'nominal' },
  },
});

describe('createSliceIndex', () => {
  it.each(['line', 'area'] as const)('finds the series within reach on a %s chart', (mark) => {
    const index = createSliceIndex(compileChart(trend(mark), size));
    const high = index.groups.find((group) => group.seriesKey === 'high')!;
    const [x, point] = [...high.pointsByX.entries()].at(-1)!;
    const seriesAt = (y: number) => index.locate(x, y)?.group?.seriesKey ?? null;
    expect([0, 2, 18, 19].map((away) => seriesAt(point.y + away))).toEqual([
      'high',
      'high',
      'high',
      null,
    ]);
  });

  it('snaps to the nearest x before choosing a series', () => {
    const index = createSliceIndex(compileChart(trend('line'), size));
    const low = index.groups.find((group) => group.seriesKey === 'low')!;
    const [first, second] = [...low.pointsByX.keys()];
    const near = second - (second - first) * 0.2;
    const hit = index.locate(near, low.pointsByX.get(second)!.y);
    expect([hit?.snappedX, hit?.group?.seriesKey]).toEqual([second, 'low']);
  });

  it('keeps layers apart when x is independent', () => {
    const second: ChartSpec = {
      ...trend('line'),
      data: [
        { x: 100, y: 40, s: 'other' },
        { x: 300, y: 45, s: 'other' },
      ],
    };
    const spec: LayerSpec = {
      layer: [trend('line'), second],
      resolve: { scale: { x: 'independent' } },
    };
    const index = createSliceIndex(compileLayer(spec, size));
    expect(index.layers.map(({ groups }) => groups.map((g) => g.seriesKey).sort())).toEqual([
      ['high', 'low'],
      ['other'],
    ]);
  });

  it('finds nothing on a chart without trend marks', () => {
    const bars: ChartSpec = {
      mark: 'bar',
      data: [{ name: 'A', y: 1 }],
      encoding: {
        x: { field: 'name', type: 'nominal' },
        y: { field: 'y', type: 'quantitative' },
      },
    };
    const index = createSliceIndex(compileChart(bars, size));
    expect(index.groups).toEqual([]);
    expect(index.locate(100, 100)).toBeNull();
  });
});

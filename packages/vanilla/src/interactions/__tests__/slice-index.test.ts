/** Finds the series nearest a point from layout data, without a painted chart (#265). */
import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { compileChart, compileLayer } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { createContainer, createMouseEvent } from '../../__test-fixtures__/dom';
import { createChart } from '../../mount';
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

describe('trend clicks after the chart rewires its handlers', () => {
  it('reports the isolated interval under the pointer after switching to edit mode', () => {
    const host = createContainer();
    const data = [2, 3, null, 5, null, 6, 7].map((low, x) => ({
      x,
      low,
      high: low === null ? null : low + 1,
    }));
    const clicked: unknown[] = [];
    const chart = createChart(
      host,
      {
        mark: 'area',
        animation: false,
        data,
        encoding: {
          x: { field: 'x', type: 'quantitative' },
          y: { field: 'low', type: 'quantitative' },
          y2: { field: 'high', type: 'quantitative' },
        },
      },
      {
        interaction: 'read',
        autoResize: false,
        onEdit() {},
        onMarkClick: ({ datum }) => clicked.push(datum),
      },
    );
    try {
      chart.setInteraction('edit');
      const svg = host.querySelector('svg')!;
      Object.defineProperty(svg, 'getBoundingClientRect', {
        value: () => host.getBoundingClientRect(),
      });
      const interval = chart.layout.marks.find((mark) => mark.type === 'rule')!;
      svg
        .querySelector('[data-voronoi-overlay]')!
        .dispatchEvent(createMouseEvent('click', interval.x1 + 3, (interval.y1 + interval.y2) / 2));
      expect(clicked).toEqual([data[3]]);
      expect(chart.getSelectedElement()).toMatchObject({ type: 'series', series: null });
    } finally {
      chart.destroy();
      host.remove();
    }
  });

  it('forwards a scaled click once after an update enables series search in select mode', () => {
    const host = createContainer();
    const events: unknown[] = [];
    host.addEventListener('click', () => events.push('host'));
    const spec = {
      mark: 'line',
      animation: false,
      data: ['A', 'B'].flatMap((s, i) => [1, 2, 3].map((x) => ({ x, y: 25 + 50 * i, s }))),
      encoding: {
        x: { field: 'x', type: 'quantitative' },
        y: { field: 'y', type: 'quantitative', scale: { domain: [0, 100] } },
        color: { field: 's', type: 'nominal' },
      },
    } satisfies ChartSpec;
    const chart = createChart(host, spec, {
      interaction: 'select',
      autoResize: false,
      onMarkClick: ({ datum }) => events.push(datum),
    });
    try {
      chart.update({ ...spec, seriesSearch: true });
      chart.resize();
      const svg = host.querySelector('svg.oc-chart')!;
      Object.defineProperty(svg, 'viewBox', { value: { baseVal: chart.layout.dimensions } });
      svg.getBoundingClientRect = () => new DOMRect(10, 20, 300, 200);
      const line = chart.layout.marks.find(
        (mark) => mark.type === 'line' && mark.seriesKey === 'B',
      );
      if (line?.type !== 'line') throw new Error('Missing line B');
      const { x, y } = line.dataPoints![1];
      const overlay = svg.querySelector('[data-voronoi-overlay]')!;
      for (const offset of [8, 12]) {
        overlay.dispatchEvent(createMouseEvent('click', 10 + x / 2, 20 + y / 2 - offset));
      }
      expect(events).toEqual([spec.data[3], 'host', 'host']);
    } finally {
      chart.destroy();
      host.remove();
    }
  });
});

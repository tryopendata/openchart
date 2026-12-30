/** Trend clicks after the chart rewires its reader and editing handlers. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { createContainer, createMouseEvent } from '../../__test-fixtures__/dom';
import { createChart } from '../../mount';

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
    const line = chart.layout.marks.find((mark) => mark.type === 'line' && mark.seriesKey === 'B');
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

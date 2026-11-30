import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { createChart } from '../mount';
import { renderStaticSVG } from '../static';

const spec: ChartSpec = {
  mark: 'line',
  data: ['Germany', 'France', 'Italy'].flatMap((country, i) =>
    [2020, 2021, 2022].map((year, j) => ({
      country,
      year: String(year),
      value: [
        [10, 12, 14],
        [9, 10, 11],
        [5, 6, 7],
      ][i][j],
    })),
  ),
  encoding: {
    x: { field: 'year', type: 'temporal' },
    y: { field: 'value', type: 'quantitative' },
    color: { field: 'country', type: 'nominal', highlight: ['Germany'] },
  },
  animation: false,
};

function checkFills(root: ParentNode) {
  const text = (key: string, kind: string) =>
    root.querySelector<SVGElement>(`[data-endpoint-key="${key}"] .oc-endpoint-${kind}`);
  expect(text('France', 'label')?.style.fill).toBe('#71717a');
  expect(text('France', 'value')?.style.fill).toBe('#71717a');
  const swatch = root.querySelector('[data-endpoint-key="Germany"] .oc-endpoint-swatch-line');
  expect(text('Germany', 'label')?.style.fill).toBe(swatch?.getAttribute('stroke'));
}

describe('muted endpoint rendering', () => {
  it('uses readable muted text in a mounted chart', () => {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 680 });
    Object.defineProperty(container, 'clientHeight', { value: 300 });
    document.body.appendChild(container);
    const chart = createChart(container, spec, { autoResize: false });
    try {
      checkFills(container);
    } finally {
      chart.destroy();
      container.remove();
    }
  });

  it('uses the same fills in static SVG', () => {
    const root = document.createElement('div');
    root.innerHTML = renderStaticSVG(spec, { width: 680, height: 300 });
    checkFills(root);
  });

  it('uses authored axis ink for muted dates while keeping swatches and markers muted', () => {
    const root = document.createElement('div');
    root.innerHTML = renderStaticSVG(
      {
        ...spec,
        data: spec.data.filter((row) => row.country !== 'France' || row.year !== '2022'),
        endpointLabels: { showLeader: true },
        theme: { colors: { axis: '#666666' } },
      },
      { width: 680, height: 400 },
    );
    const france = root.querySelector('[data-endpoint-key="France"]')!;
    expect(france.querySelector<SVGElement>('.oc-endpoint-date')?.style.fill).toBe('#666666');
    expect(france.querySelector('.oc-endpoint-swatch-line')?.getAttribute('stroke')).toBe(
      '#d4d4d8',
    );
    expect(france.querySelector('.oc-endpoint-marker')?.getAttribute('stroke')).toBe('#d4d4d8');
  });
});

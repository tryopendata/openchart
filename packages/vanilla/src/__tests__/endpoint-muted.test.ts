import { type ChartSpec, contrastRatio } from '@opendata-ai/openchart-core';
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

describe('endpoint name contrast', () => {
  for (const [mark, darkMode, surface, series] of [
    ['line', false, '#fafafa', '#9e6a16'],
    ['area', false, '#ffffff', '#b08652'],
    ['area', false, 'transparent', '#b08652'],
    ['line', false, 'transparent', '#9b6d1d'],
    ['line', true, '#18181b', '#275b61'],
  ] as const) {
    it(`keeps the ${mark} swatches on both ends while fitting the names to ${surface}`, () => {
      const chartSpec: ChartSpec = {
        ...spec,
        mark,
        encoding: {
          ...spec.encoding,
          color: {
            field: 'country',
            type: 'nominal',
            scale: { range: [series, '#805b88', '#116644'] },
          },
        },
        endpointLabels: { ends: 'both' },
        theme: { colors: { background: surface } },
      };
      const check = (root: ParentNode) => {
        for (const side of ['leading', 'trailing']) {
          const row = root.querySelector(
            `[data-endpoint-side="${side}"] [stroke="${series}"].oc-endpoint-swatch-line`,
          )?.parentElement;
          const name = row?.querySelector<SVGElement>('.oc-endpoint-label');
          expect(name?.textContent).toBe('Germany');
          const paper = surface === 'transparent' ? '#fafafa' : surface;
          expect(contrastRatio(name!.style.fill, paper)).toBeGreaterThanOrEqual(4.5);
        }
      };
      const host = document.createElement('div');
      Object.defineProperty(host, 'clientWidth', { value: 880 });
      Object.defineProperty(host, 'clientHeight', { value: 400 });
      document.body.appendChild(host);
      const chart = createChart(host, chartSpec, {
        autoResize: false,
        darkMode: darkMode ? 'force' : 'off',
      });
      try {
        check(host);
        const detached = document.createElement('div');
        detached.innerHTML = renderStaticSVG(chartSpec, {
          width: 880,
          height: 400,
          darkMode: darkMode ? 'force' : 'off',
        });
        check(detached);
      } finally {
        chart.destroy();
        host.remove();
      }
    });
  }
});

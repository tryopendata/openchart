import { contrastRatio, type SankeySpec } from '@opendata-ai/openchart-core';
import { afterEach, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createSankey } from '../sankey-mount';

const flows: SankeySpec = {
  type: 'sankey',
  animation: false,
  data: [
    { from: 'Supply', to: 'Grid', amount: 10 },
    { from: 'Grid', to: 'Homes', amount: 10 },
  ],
  encoding: {
    source: { field: 'from', type: 'nominal' },
    target: { field: 'to', type: 'nominal' },
    value: { field: 'amount', type: 'quantitative', format: '.2f' },
  },
};

afterEach(() => {
  document.body.innerHTML = '';
});

function exported(svg: string) {
  return new DOMParser().parseFromString(svg, 'image/svg+xml');
}

it('backs inline names and values over bright ribbons while keeping gutter labels bare', () => {
  const host = createContainer(680, 420);
  const chart = createSankey(host, flows, {
    darkMode: 'force',
    theme: {
      colors: {
        categorical: ['#75c2f2', '#fecf7e', '#f8d6fa'],
        text: { light: '#222222', dark: '#fafafa' },
        axis: { light: '#333333', dark: '#cccccc' },
      },
    },
  });
  const surface = chart.layout.theme.colors.neutral.surface;
  for (const root of [host, exported(chart.export('svg') as string)]) {
    const labels = [...root.querySelectorAll<SVGTextElement>('.oc-sankey-label')];
    expect(labels.map((label) => [label.textContent, label.getAttribute('stroke')])).toEqual([
      ['Supply10.00', null],
      ['Grid10.00', surface],
      ['Homes10.00', null],
    ]);
    const grid = labels[1];
    expect(grid.getAttribute('paint-order')).toBe('stroke');
    expect(Number(grid.getAttribute('stroke-width'))).toBeGreaterThanOrEqual(3);
    const value = grid.querySelector<SVGElement>('.oc-sankey-label-value')!;
    expect(value.getAttribute('dx')).toBe('5');
    expect([grid.style.fill, value.style.fill]).toEqual(['#fafafa', '#cccccc']);
    for (const ink of [grid.style.fill, value.style.fill]) {
      expect(contrastRatio(ink, surface)).toBeGreaterThanOrEqual(4.5);
    }
  }
  chart.destroy();
});

const sources = ['Hydro', 'Wind', 'Sun', 'Geothermal', 'Coal', 'Net imports', 'Biomass', 'Gas'];
const amounts = [0.83, 1.54, 1.11, 0.11, 7.87, 0.01, 5.11, 90];

it.each([12, 14])('connects displaced names and values to their own node at %ipx', (size) => {
  for (const width of [320, 330, 360, 680]) {
    const host = createContainer(width, 460);
    const chart = createSankey(host, {
      ...flows,
      nodeSort: sources,
      theme: { fonts: { sizes: { axisTick: size, small: size } } },
      data: sources.map((from, i) => ({
        from,
        to: 'Electricity generation',
        amount: amounts[i],
      })),
    });
    for (const root of [host, exported(chart.export('svg') as string)]) {
      const labels = [...root.querySelectorAll('.oc-sankey-label')];
      expect(labels.map((label) => label.getAttribute('data-node-id'))).toEqual([
        ...sources,
        'Electricity generation',
      ]);
      for (const [i, id] of sources.entries()) {
        const label = labels[i];
        const rect = root.querySelector(`.oc-sankey-node[data-node-id="${id}"] rect`)!;
        const y = Number(rect.getAttribute('y'));
        const height = Number(rect.getAttribute('height'));
        expect(label.textContent).toBe(id + amounts[i].toFixed(2));
        const centre = Number(label.getAttribute('y'));
        const line = label.querySelector('line:last-of-type');
        if (centre < y - size || centre > y + height + size) {
          expect(line, `${id} at ${width}px`).not.toBeNull();
        }
        if (line) {
          const edge = Number(rect.getAttribute('x')) + Number(rect.getAttribute('width'));
          expect(Number(line.getAttribute('x2'))).toBe(edge);
          expect(Number(line.getAttribute('y2'))).toBeCloseTo(y + height / 2);
          expect(Number(line.getAttribute('x1'))).toBeGreaterThan(edge);
          expect(Number(line.getAttribute('x1'))).toBeLessThan(Number(label.getAttribute('x')));
          const name = label.querySelector('tspan')!;
          expect(Number(line.getAttribute('y1'))).toBeCloseTo(Number(name.getAttribute('y')));
          expect(line.getAttribute('stroke')).toBe(chart.layout.theme.colors.text);
        }
      }
    }
    chart.destroy();
  }
});

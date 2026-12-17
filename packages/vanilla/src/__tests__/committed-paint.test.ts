import type { ChartSpec, TableSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { createTable } from '../table-mount';

const data = [
  { a: 'Ohio', b: 8 },
  { a: 'Iowa', b: 4 },
];
const chart: ChartSpec = {
  mark: 'bar',
  animation: false,
  data,
  encoding: {
    x: { field: 'a', type: 'nominal' },
    y: { field: 'b', type: 'quantitative' },
  },
  labels: { color: 'var(--oc-positive)' },
};
const table: TableSpec = {
  type: 'table',
  animation: false,
  data,
  columns: [{ key: 'a', label: 'State' }],
  chrome: { title: 'States' },
  theme: { chrome: { title: { color: 'var(--oc-positive)' } } },
};

it('projects the active palette into labels and keeps authored expressions for later calls', () => {
  const host = createContainer(680, 420);
  const instance = createChart(host, chart, { autoResize: false });
  const labels = () =>
    [...host.querySelectorAll<SVGElement>('.oc-mark-label')].map((el) => el.style.fill);
  try {
    expect(labels()).toEqual(['#15803d', '#15803d']);
    instance.setTheme({ darkMode: 'force' });
    expect(labels()).toEqual(['#4ade80', '#4ade80']);
    expect(
      [
        ...instance
          .export('svg')
          .matchAll(/<text class="oc-mark-label"[^>]*style="fill: ([^;]+);/g),
      ].map((match) => match[1]),
    ).toEqual(['#4ade80', '#4ade80']);
    instance.setTheme({ theme: { colors: { positive: '#118844' } } });
    expect(labels()).toEqual(['#118844', '#118844']);
    instance.update({ ...chart, labels: { color: 'var(--unavailable)' } });
    expect(() => instance.export('svg')).toThrow('/labels/color');
    expect(instance.export('csv')).toContain('Ohio');
    instance.update(chart);
    expect(labels()).toEqual(['#118844', '#118844']);
    expect(chart.labels).toEqual({ color: 'var(--oc-positive)' });
  } finally {
    instance.destroy();
  }
});

it('keeps the accepted paint on table exports until refresh', async () => {
  const host = createContainer(680, 420);
  host.style.setProperty('--oc-positive', '#124589');
  const instance = createTable(host, table, { autoResize: false });
  try {
    host.style.setProperty('--oc-positive', '#551188');
    expect(await instance.export('svg')).toContain('#124589');
    instance.refreshTheme();
    expect(await instance.export('svg')).toContain('#551188');
    expect(table.theme?.chrome?.title?.color).toBe('var(--oc-positive)');
  } finally {
    instance.destroy();
  }
});

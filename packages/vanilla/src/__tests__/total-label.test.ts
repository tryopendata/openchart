import type { TableSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { renderStaticSVG } from '../static';
import { createTable } from '../table-mount';

const data = [
  { Trips: 1200, Route: 7, Area: 'West 1' },
  { Trips: 800, Route: 19, Area: 'West 2' },
];
const trips = { key: 'Trips' };
const route = { key: 'Route', total: false };
const custom = { label: 'All trips' };
const longLabel = 'All trips to and from the central railway station in the previous calendar year';
const size = { width: 768, height: 480 };

function parse(svg: string) {
  return new DOMParser().parseFromString(svg, 'image/svg+xml');
}

function footer(root: Document | HTMLElement) {
  const group = root.querySelector('.oc-table-total')!;
  return {
    text: group.textContent?.replace(/\s/g, ''),
    columns: [...group.querySelectorAll('[data-column]')].map((cell) => [
      cell.getAttribute('data-column'),
      cell.textContent?.replace(/\s/g, ''),
    ]),
  };
}

const cases: {
  name: string;
  columns: TableSpec['columns'];
  totalRow: TableSpec['totalRow'];
  label: string;
  values: string[];
  width?: number;
}[] = [
  {
    name: 'summed first column',
    columns: [trips, route],
    totalRow: custom,
    label: 'All trips',
    values: ['2,000', ''],
  },
  {
    name: 'free first column',
    columns: [route, trips],
    totalRow: custom,
    label: 'All trips',
    values: ['All trips', '2,000'],
  },
  ...[330, 360, 480, 768].map((width) => ({
    name: `a long label at ${width}px and a free first column`,
    width,
    columns: [
      { ...route, priority: 1 as const },
      { ...trips, priority: 1 as const },
    ],
    totalRow: { label: longLabel },
    label: longLabel,
    values: ['', '2,000'],
  })),
  { name: 'one column', columns: [trips], totalRow: true, label: 'Total', values: ['2,000'] },
  {
    name: 'all numeric',
    columns: [trips, { key: 'Route' }],
    totalRow: {},
    label: 'Total',
    values: ['2,000', '26'],
  },
  {
    name: 'suppressed label',
    columns: [route, trips],
    totalRow: { label: '' },
    label: '',
    values: ['', '2,000'],
  },
  {
    name: 'invalid label',
    columns: [trips],
    totalRow: { label: 42 as unknown as string },
    label: 'Total',
    values: ['2,000'],
  },
];

it.each(cases)('keeps totals aligned in the live, static and exported table with $name', async ({
  columns,
  totalRow,
  label,
  values,
  width = size.width,
}) => {
  const spec: TableSpec = { type: 'table', animation: false, data, columns, totalRow };
  const host = createContainer(width, size.height);
  const table = createTable(host, spec, { autoResize: false });
  try {
    const images = [
      parse(renderStaticSVG(spec, { ...size, width })),
      parse(await table.export('svg', { embedFonts: false })),
    ];
    const text = (label + values.filter((value) => value !== label).join('')).replace(/\s/g, '');
    const totals = columns.map(({ key }, i) => [key, values[i].replace(/\s/g, '')]);
    for (const root of [host, ...images]) {
      const actual = footer(root);
      expect(actual.text).toBe(text);
      expect(actual.columns).toEqual(totals);
    }
    if (label) {
      expect(host.querySelector('tfoot tr:last-child')?.getAttribute('aria-label')).toBe(label);
      for (const image of images)
        expect(image.querySelector('.oc-graphic')?.getAttribute('aria-label')).toContain(label);
    }
  } finally {
    table.destroy();
    host.remove();
  }
});

it('sums the entire filtered result on a later page and keeps the author description', async () => {
  const spec: TableSpec = {
    type: 'table',
    animation: false,
    data: [...data, { Trips: 100, Route: 8, Area: 'East' }],
    columns: [trips, { key: 'Area' }],
    totalRow: custom,
    search: true,
    pagination: { pageSize: 1 },
    a11y: { description: 'Trips by area' },
  };
  const host = createContainer();
  const table = createTable(host, spec, { autoResize: false });
  try {
    table.setState({ search: 'West', page: 1 });
    table.setTheme({ darkMode: 'force' });
    table.resize();
    const image = parse(await table.export('svg', { embedFonts: false }));
    expect(image.querySelector('.oc-graphic')?.getAttribute('aria-label')).toBe('Trips by area');
    expect(
      [host, image].map((root) => [
        root.querySelector('tbody,.oc-table-body')?.textContent,
        footer(root).text,
      ]),
    ).toEqual([
      ['800West 2', 'Alltrips2,000'],
      ['800West 2', 'Alltrips2,000'],
    ]);
  } finally {
    table.destroy();
    host.remove();
  }
});

it('fits long labels above sums without clipping the bottom of the image', () => {
  const label = longLabel;
  const spec: TableSpec = { type: 'table', data, columns: [trips], totalRow: { label } };
  for (const width of [330, 360, 680])
    for (const axisTick of [12, 14]) {
      const doc = parse(
        renderStaticSVG(spec, { width, theme: { fonts: { sizes: { axisTick } } } }),
      );
      const lines = [...doc.querySelectorAll('.oc-table-total text')].filter(
        (node) => node.textContent,
      );
      expect(lines.map((node) => node.textContent).join(' ')).toBe(`${label} 2,000`);
      const y = lines.map((node) => Number(node.getAttribute('y')));
      for (let i = 1; i < y.length; i++) expect(y[i] - y[i - 1]).toBeGreaterThanOrEqual(14);
      expect(y[y.length - 1] + 8).toBeLessThanOrEqual(
        Number(doc.querySelector('svg')?.getAttribute('height')),
      );
    }
});

it.each([
  'cards',
  'priority',
] as const)('keeps the label visible in %s when the leading column is hidden', (mobileLayout) => {
  const host = createContainer(330);
  const spec: TableSpec = {
    type: 'table',
    animation: false,
    data,
    mobileLayout,
    columns: [
      { ...route, priority: 3 },
      { ...trips, priority: 1 },
    ],
    totalRow: custom,
    stickyFirstColumn: true,
  };
  const table = createTable(host, spec, { autoResize: false });
  try {
    const visible = [...host.querySelectorAll('tfoot td:not([hidden]):not([data-priority="3"])')];
    expect(visible.map((cell) => cell.textContent).join('')).toBe('All trips2,000');
    expect(footer(parse(renderStaticSVG(spec, { width: 330 })))).toEqual({
      text: 'Alltrips2,000',
      columns: [['Trips', '2,000']],
    });
  } finally {
    table.destroy();
    host.remove();
  }
});

it('uses a free first cell while a secondary column is visible', () => {
  const spec: TableSpec = {
    type: 'table',
    data,
    animation: false,
    totalRow: custom,
    columns: [{ ...route, priority: 2 }, trips],
  };
  const host = createContainer(size.width, size.height);
  const table = createTable(host, spec, { autoResize: false });
  try {
    for (const root of [host, parse(renderStaticSVG(spec, size))]) {
      expect(footer(root)).toEqual({
        text: 'Alltrips2,000',
        columns: [
          ['Route', 'Alltrips'],
          ['Trips', '2,000'],
        ],
      });
    }
  } finally {
    table.destroy();
    host.remove();
  }
});

it.each([
  true,
  false,
])('keeps an unbroken label inside the image with a summed first column = %s', (summed) => {
  const label = 'W'.repeat(80);
  const spec: TableSpec = {
    type: 'table',
    data,
    animation: false,
    totalRow: { label },
    columns: summed ? [trips] : [route, trips],
    mobileLayout: 'scroll',
  };
  for (const width of [330, 360, 680])
    for (const axisTick of [12, 14]) {
      const svg = parse(
        renderStaticSVG(spec, { width, theme: { fonts: { sizes: { axisTick } } } }),
      );
      const lines = [...svg.querySelectorAll('.oc-table-total text')]
        .map((line) => line.textContent)
        .filter(Boolean);
      expect(lines.join('')).toBe(`${label}2,000`);
      for (const line of lines.slice(0, -1)) expect(line!.length * 12).toBeLessThan(width);
    }
});

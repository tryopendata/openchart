/**
 * Totals label regressions beyond the shared contract test: the spanning label
 * row belongs to no column, so column selection and the priority layout skip
 * it, and it follows updates, resizes and label normalization.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { compileTable } from '@opendata-ai/openchart-engine';
import { afterEach, expect, it } from 'vitest';
import { createTable, type TableInstance } from '../table-mount';

const data = [
  { Trips: 1200, Route: 7, Area: 'West', Region: 'W' },
  { Trips: 800, Route: 19, Area: 'East', Region: 'E' },
];

/** Summed first column, so the label needs its own row. */
const spec: TableSpec = {
  type: 'table',
  animation: false,
  data,
  columns: [
    { key: 'Trips', priority: 1 },
    { key: 'Route', total: false, priority: 2 },
    { key: 'Area', priority: 1 },
  ],
  totalRow: { label: 'All trips' },
};

let table: TableInstance | undefined;
let host: HTMLDivElement | undefined;

afterEach(() => {
  table?.destroy();
  host?.remove();
  table = undefined;
  host = undefined;
});

/** A host whose measured width the test can change before calling `resize()`. */
function mount(tableSpec: TableSpec, width: { value: number }, options = {}) {
  host = document.createElement('div');
  Object.defineProperty(host, 'getBoundingClientRect', {
    value: () => ({ width: width.value, height: 480, top: 0, left: 0, x: 0, y: 0 }),
  });
  document.body.appendChild(host);
  table = createTable(host, tableSpec, { autoResize: false, ...options });
  return host;
}

function labelRows(root: HTMLElement) {
  return [...root.querySelectorAll('tfoot tr.oc-table-total-label')];
}

it('selects the column in the sums row and leaves the label row unmarked', () => {
  const root = mount(spec, { value: 800 }, { interaction: 'select' });
  root.querySelector<HTMLElement>('.oc-table-col-select[data-column-index="0"]')?.click();

  const sums = root.querySelector('tfoot tr:last-child')!;
  expect(sums.children[0].hasAttribute('data-selected')).toBe(true);
  expect(labelRows(root)[0].querySelector('[data-selected]')).toBeNull();
});

it('spans the label over the drawn columns in priority mode and restores it when wide', () => {
  const width = { value: 330 };
  const root = mount(
    {
      ...spec,
      columns: [...spec.columns, { key: 'Region', priority: 2 }],
      mobileLayout: 'priority',
    },
    width,
  );

  const [labelRow] = labelRows(root);
  const label = labelRow.querySelector('td')!;
  // Trips and Area stay, Route and Region hide behind the Details column.
  expect(label.colSpan).toBe(3);
  expect(label.hidden).toBe(false);
  expect(labelRow.querySelector('.oc-table-details')).toBeNull();
  expect(root.querySelector('tfoot tr:last-child .oc-table-details')).not.toBeNull();

  width.value = 800;
  table!.resize();
  expect(labelRows(root).map((row) => row.querySelector('td')?.colSpan)).toEqual([4]);
  expect(root.querySelector('.oc-table-details')).toBeNull();
});

it('keeps one label row through updates and drops it when the label is emptied', () => {
  const root = mount(spec, { value: 800 });
  table!.setTheme({ darkMode: 'force' });
  table!.update({ ...spec, totalRow: { label: 'Every trip' } });

  expect(labelRows(root).map((row) => row.textContent)).toEqual(['Every trip']);
  expect(root.querySelector('tfoot tr:last-child')?.getAttribute('aria-label')).toBe('Every trip');

  table!.update({ ...spec, totalRow: { label: '' } });
  expect(labelRows(root)).toEqual([]);
  expect(root.querySelector('tfoot tr:last-child')?.hasAttribute('aria-label')).toBe(false);
  expect(root.querySelector('tfoot')?.textContent).toBe('2,000');
});

it.each([
  [{}, 'Total'],
  [{ label: null as unknown as string }, 'Total'],
  [{ label: '' }, ''],
  [{ label: 'Sum' }, 'Sum'],
])('normalizes the totals label %j to %j', (totalRow, label) => {
  const layout = compileTable({ ...spec, totalRow }, { width: 640, height: 400 });
  expect(layout.totalRow?.label).toBe(label);
});

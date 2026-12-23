/**
 * The column a chart-name repair suggests works everywhere a table is shown: the header, the
 * formatted value, sorting, search, the accessible names and the static image.
 */
import type { TableSpec } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { afterEach, expect, it, vi } from 'vitest';
import { renderStaticSVG } from '../static';
import { createTable } from '../table-mount';

const rows = [{ revenue: 42 }, { revenue: 7 }, { revenue: 1300 }];

function correctedSpec(): TableSpec {
  const authored = {
    type: 'table',
    data: rows,
    columns: [{ field: 'revenue', title: 'Sales', format: '$,.0f' }],
  };
  const suggestion = validateSpec(authored).errors[0].suggestion ?? '';
  const column = JSON.parse(suggestion.slice(suggestion.indexOf('{'), suggestion.indexOf('}') + 1));
  return { ...authored, columns: [column], search: true, animation: false } as TableSpec;
}

const cells = (root: ParentNode) =>
  [...root.querySelectorAll('tbody td')].map((cell) => cell.textContent);

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

it('mounts, sorts and searches a corrected column', () => {
  vi.useFakeTimers();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const table = createTable(container, correctedSpec());

  const header = container.querySelector('thead th');
  expect(header?.getAttribute('scope')).toBe('col');
  const sort = container.querySelector('[data-sort-column="revenue"]');
  expect(header?.textContent).toContain('Sales');
  expect(sort?.getAttribute('aria-label')).toBe('Sort by Sales');
  expect(cells(container)).toEqual(['$42', '$7', '$1,300']);

  sort?.dispatchEvent(new Event('click', { bubbles: true }));
  expect(cells(container)).toEqual(['$7', '$42', '$1,300']);
  expect(container.querySelector('thead th')?.getAttribute('aria-sort')).toBe('ascending');

  const input = container.querySelector('.oc-table-search input') as HTMLInputElement;
  input.value = '42';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  vi.advanceTimersByTime(200);
  expect(cells(container)).toEqual(['$42']);
  table.destroy();
});

it('draws a corrected column in the static image', () => {
  const svg = renderStaticSVG(correctedSpec(), { width: 400, height: 300 });
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const texts = [...doc.querySelectorAll('.oc-table-cell text')].map((el) => el.textContent);
  // The static header applies the live table's uppercase transform to its text.
  expect(texts).toEqual(['SALES', '$42', '$7', '$1,300']);
});

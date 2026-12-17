import type { TableSpec } from '@opendata-ai/openchart-core';
import { cleanup, render, waitFor } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { DARK_MODE_KEY } from '../context';
import DataTable from '../DataTable.svelte';

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const tableSpec: TableSpec = {
  type: 'table',
  data: [
    { name: 'Alice', age: 30, city: 'Portland' },
    { name: 'Bob', age: 25, city: 'Seattle' },
    { name: 'Charlie', age: 35, city: 'Denver' },
  ],
  columns: [
    { key: 'name', label: 'Name' },
    { key: 'age', label: 'Age' },
    { key: 'city', label: 'City' },
  ],
  chrome: { title: 'People Table' },
};

const updatedSpec: TableSpec = {
  type: 'table',
  data: [
    { x: 1, y: 2 },
    { x: 3, y: 4 },
  ],
  columns: [
    { key: 'x', label: 'X Value' },
    { key: 'y', label: 'Y Value' },
  ],
  chrome: { title: 'Updated Table' },
};

// ---------------------------------------------------------------------------
// Helper: render DataTable and wait for the table to mount ($effect is deferred)
// ---------------------------------------------------------------------------

async function renderTable(props: { spec: TableSpec; [key: string]: unknown }) {
  const result = render(DataTable, { props });
  await waitFor(() => {
    expect(result.container.querySelector('table')).not.toBeNull();
  });
  return result;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

afterEach(() => {
  cleanup();
});

describe('<DataTable />', () => {
  it('renders a table', async () => {
    const { container } = await renderTable({ spec: tableSpec });
    const table = container.querySelector('table');
    expect(table).not.toBeNull();
  });

  it('renders correct number of columns', async () => {
    const { container } = await renderTable({ spec: tableSpec });
    const headers = container.querySelectorAll('thead th');
    expect(headers.length).toBe(3);
  });

  it('renders correct number of rows', async () => {
    const { container } = await renderTable({ spec: tableSpec });
    const rows = container.querySelectorAll('tbody tr');
    expect(rows.length).toBe(3);
  });

  it('spec changes trigger re-render', async () => {
    const { container, rerender } = await renderTable({ spec: tableSpec });

    const titleBefore = container.querySelector('.oc-table-title');
    expect(titleBefore?.textContent).toBe('People Table');

    await rerender({ spec: updatedSpec });
    await waitFor(() => {
      expect(container.querySelector('.oc-table-title')?.textContent).toBe('Updated Table');
    });

    const headersAfter = container.querySelectorAll('thead th');
    expect(headersAfter.length).toBe(2);
  });

  it('unmounting cleans up', async () => {
    const { container, unmount } = await renderTable({ spec: tableSpec });

    const tableBefore = container.querySelector('table');
    expect(tableBefore).not.toBeNull();

    unmount();

    expect(container.querySelector('table')).toBeNull();
  });

  it('className passes through', async () => {
    const { container } = await renderTable({ spec: tableSpec, class: 'my-table' });

    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper?.className).toContain('my-table');
  });

  it('renders with dark mode option', async () => {
    const { container } = await renderTable({ spec: tableSpec, darkMode: 'force' });

    const table = container.querySelector('table');
    expect(table).not.toBeNull();
  });

  it('style prop passes through to wrapper div', async () => {
    const { container } = await renderTable({
      spec: tableSpec,
      style: 'border: 1px solid red',
    });

    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper?.style.border).toBe('1px solid red');
  });
});

describe('<DataTable /> controlled sort', () => {
  it('applies spec.sort when the controlled sort starts as null', async () => {
    const spec: TableSpec = { ...tableSpec, sort: { column: 'age', direction: 'asc' } };
    const { container } = await renderTable({ spec, sort: null, search: '', page: 0 });
    await waitFor(() => {
      const firstCell = container.querySelector('tbody tr td');
      expect(firstCell?.textContent).toBe('Bob');
    });
  });
});

it.each([
  'prop',
  'provider',
] as const)('restyles from %s dark mode in place, keeping a pending search and its focus', async (source) => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const mode = writable<'off' | 'force'>('off');
  const initialDarkMode: 'off' = 'off';
  const reactiveMode = fromStore(mode);
  const searches: string[] = [];
  const view = render(DataTable, {
    props: {
      spec: { ...tableSpec, search: true },
      onsearchchange: (query: string) => searches.push(query),
      ...(source === 'prop' ? { darkMode: initialDarkMode } : {}),
    },
    context: new Map([[DARK_MODE_KEY, () => reactiveMode.current]]),
  });
  onTestFinished(() => view.unmount());
  const searchInput = () =>
    view.container.querySelector<HTMLInputElement>('.oc-table-search input')!;
  const names = () =>
    [...view.container.querySelectorAll('tbody tr')].map(
      (row) => row.querySelector('td')?.textContent,
    );
  expect(view.container.querySelector('.oc-dark')).toBeNull();
  searchInput().focus();
  searchInput().value = 'Bo';
  searchInput().setSelectionRange(2, 2);
  searchInput().dispatchEvent(new Event('input', { bubbles: true }));

  if (source === 'prop') await view.rerender({ darkMode: 'force' });
  else flushSync(() => mode.set('force'));

  expect(view.container.querySelector('.oc-dark')).not.toBeNull();
  expect(document.activeElement).toBe(searchInput());
  expect(searchInput().value).toBe('Bo');
  expect(names()).toEqual(['Alice', 'Bob', 'Charlie']);
  expect(searches).toEqual([]);

  vi.advanceTimersByTime(200);

  expect(names()).toEqual(['Bob']);
  expect(searches).toEqual(['Bo']);
  expect(document.activeElement).toBe(searchInput());
  expect(view.container.querySelector('.oc-dark')).not.toBeNull();
});

it('leaves the rendered table alone for an equal theme and repaints it for a changed one', async () => {
  const view = render(DataTable, {
    props: { spec: tableSpec, theme: { colors: { background: '#ffffff' } } },
  });
  onTestFinished(() => view.unmount());
  const wrapper = () => view.container.querySelector<HTMLElement>('.oc-table-wrapper');
  await waitFor(() => expect(wrapper()).not.toBeNull());
  const before = wrapper();
  expect(before?.style.background).toBe('#ffffff');

  await view.rerender({ theme: { colors: { background: '#ffffff' } } });
  expect(wrapper()).toBe(before);

  await view.rerender({ theme: { colors: { background: '#fafafa' } } });
  expect(wrapper()?.style.background).toBe('#fafafa');
  expect(view.container.textContent).toContain('People Table');
});

it('only presents interactive rows while a handler is bound', async () => {
  const clicked: unknown[] = [];
  const handler = (row: Record<string, unknown>) => clicked.push(row);
  const view = render(DataTable, { props: { spec: tableSpec } });
  const root = view.container;
  const change = (onrowclick?: typeof handler) => view.rerender({ spec: tableSpec, onrowclick });
  const row = () => root.querySelector<HTMLElement>('tbody tr')!;
  expect(row().closest('.oc-table--clickable')).toBeNull();
  await change(handler);
  expect(row().closest('.oc-table--clickable')).not.toBeNull();
  row().click();
  await change();
  expect(row().closest('.oc-table--clickable')).toBeNull();
  row().click();
  expect(clicked).toEqual([tableSpec.data[0]]);
  view.unmount();
});

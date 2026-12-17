import type { TableSpec } from '@opendata-ai/openchart-core';
import * as vanilla from '@opendata-ai/openchart-vanilla';
import { cleanup, render, waitFor } from '@testing-library/svelte';
import { fromStore, writable } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
] as const)('updates DataTable appearance in place from %s', async (source) => {
  const mounts = vi.spyOn(vanilla, 'createTable');
  const mode = writable<'off' | 'force'>('off');
  const initialDarkMode: 'off' = 'off';
  const reactiveMode = fromStore(mode);
  const view = render(DataTable, {
    props: { spec: tableSpec, ...(source === 'prop' ? { darkMode: initialDarkMode } : {}) },
    context: new Map([[DARK_MODE_KEY, () => reactiveMode.current]]),
  });
  try {
    await waitFor(() => expect(mounts).toHaveBeenCalledTimes(1));
    const instance = mounts.mock.results[0].value;
    const setTheme = vi.spyOn(instance, 'setTheme');
    if (source === 'prop') await view.rerender({ darkMode: 'force' });
    else mode.set('force');
    await waitFor(() =>
      expect(setTheme).toHaveBeenCalledExactlyOnceWith({ theme: undefined, darkMode: 'force' }),
    );
    expect(mounts).toHaveBeenCalledTimes(1);
    expect(view.container.querySelector('.oc-dark')).not.toBeNull();
  } finally {
    view.unmount();
    mounts.mockRestore();
  }
});

it('does not redraw for an equivalent theme object', async () => {
  const mounts = vi.spyOn(vanilla, 'createTable');
  const view = render(DataTable, {
    props: { spec: tableSpec, theme: { fonts: { family: 'Inter' } } },
  });
  try {
    await waitFor(() => expect(mounts).toHaveBeenCalledTimes(1));
    const instance = mounts.mock.results[0].value;
    const setTheme = vi.spyOn(instance, 'setTheme');
    await view.rerender({ theme: { fonts: { family: 'Inter' } } });
    expect(setTheme).not.toHaveBeenCalled();
    expect(mounts).toHaveBeenCalledTimes(1);
  } finally {
    view.unmount();
    mounts.mockRestore();
  }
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

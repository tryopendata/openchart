import type { TableSpec } from '@opendata-ai/openchart-core';
import * as vanilla from '@opendata-ai/openchart-vanilla';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataTable } from '../DataTable';
import { VizThemeProvider } from '../ThemeContext';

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
// Helper: render DataTable and wait for the table to mount (useEffect is deferred)
// ---------------------------------------------------------------------------

async function renderTable(props: React.ComponentProps<typeof DataTable>) {
  const result = render(<DataTable {...props} />);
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

    rerender(<DataTable spec={updatedSpec} />);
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
    const { container } = await renderTable({ spec: tableSpec, className: 'my-table' });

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
      style: { border: '1px solid red' },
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
  try {
    const component = (mode: 'off' | 'force') =>
      source === 'prop' ? (
        <DataTable spec={tableSpec} darkMode={mode} />
      ) : (
        <VizThemeProvider theme={undefined} darkMode={mode}>
          <DataTable spec={tableSpec} />
        </VizThemeProvider>
      );
    const view = render(component('off'));
    await waitFor(() => expect(mounts).toHaveBeenCalledTimes(1));
    const instance = mounts.mock.results[0].value;
    const setTheme = vi.spyOn(instance, 'setTheme');
    view.rerender(component('force'));
    await waitFor(() =>
      expect(setTheme).toHaveBeenCalledExactlyOnceWith({ theme: undefined, darkMode: 'force' }),
    );
    expect(mounts).toHaveBeenCalledTimes(1);
    expect(view.container.querySelector('.oc-dark')).not.toBeNull();
    view.unmount();
  } finally {
    mounts.mockRestore();
  }
});

it('applies a theme in place only when its content changes, not its identity', async () => {
  const mounts = vi.spyOn(vanilla, 'createTable');
  try {
    const component = (background: string) => (
      <DataTable spec={tableSpec} theme={{ colors: { background } }} />
    );
    const view = render(component('#ffffff'));
    await waitFor(() => expect(mounts).toHaveBeenCalledTimes(1));
    const setTheme = vi.spyOn(mounts.mock.results[0].value, 'setTheme');

    view.rerender(component('#ffffff'));
    await Promise.resolve();
    expect(setTheme).not.toHaveBeenCalled();

    view.rerender(component('#fafafa'));
    await waitFor(() => expect(setTheme).toHaveBeenCalledTimes(1));
    expect(mounts).toHaveBeenCalledTimes(1);
    view.unmount();
  } finally {
    mounts.mockRestore();
  }
});

import type { TableSpec } from '@opendata-ai/openchart-core';
import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import { VizDarkModeKey } from '../context';
import { DataTable } from '../DataTable';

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
// Helper: mount DataTable and wait for the vanilla adapter to render
// ---------------------------------------------------------------------------

async function mountTable(props: {
  spec: TableSpec;
  class?: string;
  darkMode?: string;
  style?: string | Record<string, string>;
}) {
  const wrapper = mount(DataTable, { props: props as Record<string, unknown> });
  await flushPromises();
  return wrapper;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('DataTable', () => {
  it('renders a table', async () => {
    const wrapper = await mountTable({ spec: tableSpec });
    const table = wrapper.find('table');
    expect(table.exists()).toBe(true);
    wrapper.unmount();
  });

  it('renders correct number of columns', async () => {
    const wrapper = await mountTable({ spec: tableSpec });
    const headers = wrapper.findAll('thead th');
    expect(headers.length).toBe(3);
    wrapper.unmount();
  });

  it('renders correct number of rows', async () => {
    const wrapper = await mountTable({ spec: tableSpec });
    const rows = wrapper.findAll('tbody tr');
    expect(rows.length).toBe(3);
    wrapper.unmount();
  });

  it('spec changes trigger re-render', async () => {
    const wrapper = await mountTable({ spec: tableSpec });

    const titleBefore = wrapper.find('.oc-table-title');
    expect(titleBefore.text()).toBe('People Table');

    await wrapper.setProps({ spec: updatedSpec });
    await flushPromises();

    const titleAfter = wrapper.find('.oc-table-title');
    expect(titleAfter.text()).toBe('Updated Table');

    const headersAfter = wrapper.findAll('thead th');
    expect(headersAfter.length).toBe(2);
    wrapper.unmount();
  });

  it('unmounting cleans up', async () => {
    const wrapper = await mountTable({ spec: tableSpec });

    const tableBefore = wrapper.find('table');
    expect(tableBefore.exists()).toBe(true);

    wrapper.unmount();

    expect(wrapper.find('table').exists()).toBe(false);
  });

  it('class prop passes through', async () => {
    const wrapper = await mountTable({ spec: tableSpec, class: 'my-table' });

    expect(wrapper.classes()).toContain('my-table');
    wrapper.unmount();
  });

  it('renders with dark mode option', async () => {
    const wrapper = await mountTable({ spec: tableSpec, darkMode: 'force' });

    const table = wrapper.find('table');
    expect(table.exists()).toBe(true);
    wrapper.unmount();
  });

  it('style prop passes through to wrapper div', async () => {
    const wrapper = await mountTable({
      spec: tableSpec,
      style: { border: '1px solid red' },
    });

    expect(wrapper.attributes('style')).toContain('border');
    wrapper.unmount();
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
  const mode = ref<'off' | 'force'>('off');
  const initialDarkMode: 'off' = 'off';
  const view = mount(DataTable, {
    attachTo: document.body,
    props: {
      spec: { ...tableSpec, search: true },
      ...(source === 'prop' ? { darkMode: initialDarkMode } : {}),
    },
    global: { provide: { [VizDarkModeKey]: mode } },
  });
  onTestFinished(() => view.unmount());
  const searchInput = () => view.get<HTMLInputElement>('.oc-table-search input').element;
  const names = () =>
    [...view.element.querySelectorAll('tbody tr')].map(
      (row) => row.querySelector('td')?.textContent,
    );
  expect(view.element.classList.contains('oc-dark')).toBe(false);
  searchInput().focus();
  searchInput().value = 'Bo';
  searchInput().setSelectionRange(2, 2);
  searchInput().dispatchEvent(new Event('input', { bubbles: true }));

  if (source === 'prop') await view.setProps({ darkMode: 'force' });
  else mode.value = 'force';
  await nextTick();

  expect(view.element.classList.contains('oc-dark')).toBe(true);
  expect(document.activeElement).toBe(searchInput());
  expect(searchInput().value).toBe('Bo');
  expect(names()).toEqual(['Alice', 'Bob', 'Charlie']);
  expect(view.emitted('update:search')).toBeUndefined();

  vi.advanceTimersByTime(200);

  expect(names()).toEqual(['Bob']);
  expect(view.emitted('update:search')).toEqual([['Bo']]);
  expect(document.activeElement).toBe(searchInput());
  expect(view.element.classList.contains('oc-dark')).toBe(true);
});

it('leaves the rendered table alone for an equal theme and repaints it for a changed one', async () => {
  const view = mount(DataTable, {
    props: { spec: tableSpec, theme: { colors: { background: '#ffffff' } } },
  });
  try {
    await flushPromises();
    const wrapper = () => view.get<HTMLElement>('.oc-table-wrapper').element;
    const before = wrapper();
    expect(before.style.background).toBe('#ffffff');

    await view.setProps({ theme: { colors: { background: '#ffffff' } } });
    await flushPromises();
    expect(wrapper()).toBe(before);

    await view.setProps({ theme: { colors: { background: '#fafafa' } } });
    await flushPromises();
    expect(wrapper().style.background).toBe('#fafafa');
    expect(view.text()).toContain('People Table');
  } finally {
    view.unmount();
  }
});

it('only presents interactive rows while a handler is bound', async () => {
  const clicked: unknown[] = [];
  const handler = (row: Record<string, unknown>) => clicked.push(row);
  const view = await mountTable({ spec: tableSpec });
  const root = view.element;
  const change = (onRowClick?: typeof handler) => view.setProps({ onRowClick });
  const row = () => root.querySelector<HTMLElement>('tbody tr')!;
  expect(row().closest('.oc-table--clickable')).toBeNull();
  await change(handler);
  expect(row().closest('.oc-table--clickable')).not.toBeNull();
  row().click();
  await change();
  expect(row().closest('.oc-table--clickable')).toBeNull();
  row().click();
  expect(clicked).toEqual([tableSpec.data[0]]);
  expect(view.emitted('row-click')).toEqual([[tableSpec.data[0]]]);
  await view.setProps({ onRowClickOnce: handler });
  expect(row().closest('.oc-table--clickable')).not.toBeNull();
  row().click();
  await flushPromises();
  expect(row().closest('.oc-table--clickable')).toBeNull();
  row().click();
  expect(clicked).toEqual([tableSpec.data[0], tableSpec.data[0]]);
  view.unmount();
});

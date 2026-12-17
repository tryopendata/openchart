/**
 * Tests for the useTable composable.
 *
 * Uses a thin harness component that attaches the composable's containerRef
 * to a div and exposes the table/state refs for assertions.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { TableInstance, TableMountOptions } from '@opendata-ai/openchart-vanilla';
import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent, h, type PropType, reactive, ref, toRef } from 'vue';
import fixtures from '../../../../scripts/verification/inputs.json';
import { useTable } from '../composables/useTable';

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const tableSpec: TableSpec = {
  type: 'table',
  data: [
    { name: 'Alice', age: 30 },
    { name: 'Bob', age: 25 },
    { name: 'Charlie', age: 35 },
  ],
  columns: [
    { key: 'name', label: 'Name' },
    { key: 'age', label: 'Age' },
  ],
};

const updatedSpec: TableSpec = {
  type: 'table',
  data: [
    { x: 1, y: 2, z: 3 },
    { x: 4, y: 5, z: 6 },
  ],
  columns: [
    { key: 'x', label: 'X' },
    { key: 'y', label: 'Y' },
    { key: 'z', label: 'Z' },
  ],
};

// ---------------------------------------------------------------------------
// Test harness
// ---------------------------------------------------------------------------

const TableHarness = defineComponent({
  props: {
    spec: {
      type: Object as PropType<TableSpec>,
      required: true,
    },
  },
  setup(props) {
    const specRef = toRef(props, 'spec');
    const { containerRef, table, state } = useTable(specRef);
    return { containerRef, table, state };
  },
  render() {
    return h('div', [
      h('div', { ref: 'containerRef', 'data-testid': 'table-container' }),
      h('span', { 'data-testid': 'has-table' }, String(this.table !== null)),
      h('span', { 'data-testid': 'page' }, String(this.state.page)),
      h('span', { 'data-testid': 'search' }, this.state.search),
      h('span', { 'data-testid': 'sort' }, this.state.sort === null ? 'null' : 'set'),
    ]);
  },
});

async function mountHarness(spec: TableSpec) {
  const wrapper = mount(TableHarness, { props: { spec } });
  await flushPromises();
  return wrapper;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useTable', () => {
  it('mounts a table instance into the container ref', async () => {
    const wrapper = await mountHarness(tableSpec);

    const container = wrapper.find('[data-testid="table-container"]');
    expect(container.find('table').exists()).toBe(true);
    expect(container.findAll('thead th').length).toBe(2);
    expect(wrapper.find('[data-testid="has-table"]').text()).toBe('true');
    wrapper.unmount();
  });

  it('exposes the initial table state after mounting', async () => {
    const wrapper = await mountHarness(tableSpec);

    expect(wrapper.find('[data-testid="page"]').text()).toBe('0');
    expect(wrapper.find('[data-testid="search"]').text()).toBe('');
    expect(wrapper.find('[data-testid="sort"]').text()).toBe('null');
    wrapper.unmount();
  });

  it('updates the table when the spec ref changes', async () => {
    const wrapper = await mountHarness(tableSpec);

    expect(wrapper.findAll('thead th').length).toBe(2);

    await wrapper.setProps({ spec: updatedSpec });
    await flushPromises();

    expect(wrapper.findAll('thead th').length).toBe(3);
    wrapper.unmount();
  });

  it('destroys the table instance on unmount', async () => {
    const wrapper = await mountHarness(tableSpec);

    const vm = wrapper.vm as unknown as { table: TableInstance | null };
    expect(vm.table).not.toBeNull();
    const table = wrapper.element.querySelector('table');
    const tableWrapper = table?.closest('.oc-table-wrapper');
    expect(tableWrapper?.parentNode).not.toBeNull();

    wrapper.unmount();

    // Vue only detaches the component root; destroy() removes the table from
    // its container, so a still-attached table means the instance leaked.
    expect(tableWrapper?.parentNode).toBeNull();
  });
});

describe('useTable controlled options', () => {
  const table = (() => {
    const row = (fixtures as unknown as Array<{ id: string; spec: TableSpec }>).find(
      (r) => r.id === 'tables/basic',
    );
    if (!row) throw new Error('Verification input "tables/basic" is missing from inputs.json');
    return { ...row.spec, animation: false } as TableSpec;
  })();

  /** Mounts the composable with a reactive options object and focuses a body cell. */
  async function mountControlled(options: TableMountOptions) {
    let hook: ReturnType<typeof useTable> | undefined;
    const Host = defineComponent({
      setup() {
        hook = useTable(ref(table), options);
        return () => h('div', { ref: hook!.containerRef });
      },
    });
    const wrapper = mount(Host, { attachTo: document.body });
    await flushPromises();
    const root = wrapper.element as HTMLElement;
    const body = root.querySelector<HTMLElement>('tbody')!;
    body.focus();
    body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const focused = () => root.querySelector('.oc-table-cell-focus')?.textContent ?? null;
    expect(focused()).not.toBeNull();
    return { wrapper, root, focused, hook: hook! };
  }

  it('applies controlled sort, search and page in place, keeping the focused cell', async () => {
    const options = reactive<TableMountOptions>({
      autoResize: false,
      externalState: { sort: null, search: '', page: 0 },
    });
    const { wrapper, root, focused, hook } = await mountControlled(options);
    const live = hook.table.value;
    const cell = focused();
    expect(cell).toBe('China');

    const sort = { column: 'population', direction: 'desc' as const };
    options.externalState = { sort, search: '', page: 0 };
    await flushPromises();
    expect(root.querySelector('th[data-column="population"]')?.getAttribute('aria-sort')).toBe(
      'descending',
    );
    expect(hook.state.value).toEqual({ sort, search: '', page: 0 });
    expect(focused()).toBe(cell);

    // An edit inside the reactive state object is followed as well.
    options.externalState!.page = 1;
    await flushPromises();
    expect(hook.state.value).toEqual({ sort, search: '', page: 1 });
    expect(focused()).toBe('United Kingdom');

    options.externalState = { sort, search: 'an', page: 0 };
    await flushPromises();
    expect(hook.state.value).toEqual({ sort, search: 'an', page: 0 });
    expect(focused()).toBe('Japan');
    expect(hook.table.value).toBe(live);
    wrapper.unmount();
  });

  it('selects a column in place and clears it, keeping the focused cell', async () => {
    const options = reactive<TableMountOptions>({ autoResize: false, interaction: 'select' });
    const { wrapper, root, focused, hook } = await mountControlled(options);
    const live = hook.table.value;
    const selected = () =>
      [...root.querySelectorAll('thead th')].findIndex((th) => th.hasAttribute('data-selected'));
    expect(selected()).toBe(-1);

    options.selectedElement = { type: 'column', key: 'population', index: 1 };
    await flushPromises();
    expect(selected()).toBe(1);
    expect(focused()).toBe('China');

    options.selectedElement = null;
    await flushPromises();
    expect(selected()).toBe(-1);
    expect(hook.table.value).toBe(live);
    wrapper.unmount();
  });
});

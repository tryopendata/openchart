/**
 * Diagnostic handlers through the Vue composables and Visualization, and the table
 * family's entrance handoff through a real creation option.
 *
 * Adding, replacing or removing `onDiagnostic` must keep the mounted figure: the reader's
 * focus and sort survive, and each report reaches whichever channel the host currently
 * holds.
 */
import type {
  ChartSpec,
  DesignDiagnostic,
  TableSpec,
  ThemeConfig,
  VizSpec,
} from '@opendata-ai/openchart-core';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import fixtures from '../../../../scripts/verification/inputs.json';
import {
  createFakeObserver,
  stubPageLayout,
} from '../../../vanilla/src/__test-fixtures__/visibility';
import { setObserverFactory } from '../../../vanilla/src/visibility';
import { useChart } from '../composables/useChart';
import { useTable } from '../composables/useTable';
import { Visualization } from '../Visualization';

afterEach(() => {
  document.body.replaceChildren();
});

const chartSpec: ChartSpec = {
  mark: 'bar',
  data: [
    { name: 'A', value: 3 },
    { name: 'B', value: 5 },
    { name: 'C', value: 2 },
  ],
  encoding: {
    x: { field: 'name', type: 'nominal' },
    y: { field: 'value', type: 'quantitative' },
  },
  chrome: { title: 'Composable chart' },
  animation: false,
};

const tableSpec: TableSpec = {
  type: 'table',
  data: [
    { name: 'Alice', age: 30 },
    { name: 'Bob', age: 25 },
    { name: 'Cleo', age: 35 },
  ],
  columns: [
    { key: 'name', label: 'Name' },
    { key: 'age', label: 'Age' },
  ],
  chrome: { title: 'Composable table' },
  animation: false,
};

type Options = {
  theme?: ThemeConfig;
  onWarn?: (message: string) => void;
  onDiagnostic?: (diagnostic: DesignDiagnostic) => void;
  watermark?: boolean;
};

const breaking = (sizes: Record<string, unknown>) =>
  ({ colors: { text: 42 }, fonts: { sizes } }) as unknown as ThemeConfig;

/**
 * Adds a structured handler, replaces it, then removes it, breaking one more theme leaf
 * at each step so every step has a new report to route. `stillReading` checks the reader
 * state the figure held.
 */
async function cycleHandlers(options: Options, warnings: string[], stillReading: () => void) {
  const first: DesignDiagnostic[] = [];
  const second: DesignDiagnostic[] = [];
  const reached = (list: DesignDiagnostic[], path: string) =>
    list.filter((d) => d.path === path).length;
  const warned = (path: string) => warnings.filter((w) => w.includes(path)).length;

  expect(warned('/component/theme/colors/text')).toBe(1);

  options.onDiagnostic = (d) => first.push(d);
  options.theme = breaking({ title: 'big' });
  await flushPromises();
  expect(reached(first, '/component/theme/fonts/sizes/title')).toBe(1);
  expect(warned('/component/theme/fonts/sizes/title')).toBe(0);
  stillReading();

  options.onDiagnostic = (d) => second.push(d);
  options.theme = breaking({ title: 'big', subtitle: -4 });
  await flushPromises();
  expect(reached(second, '/component/theme/fonts/sizes/subtitle')).toBe(1);
  expect(reached(first, '/component/theme/fonts/sizes/subtitle')).toBe(0);
  stillReading();

  options.onDiagnostic = undefined;
  options.theme = breaking({ title: 'big', subtitle: -4, source: 'x' });
  await flushPromises();
  expect(warned('/component/theme/fonts/sizes/source')).toBe(1);
  expect(reached(second, '/component/theme/fonts/sizes/source')).toBe(0);
  stillReading();
}

/** Focus the chart and arrow to a mark; returns a check that the same mark is focused. */
function focusChartMark(root: HTMLElement) {
  // The composable's container takes the chart's root class itself.
  const host = root.querySelector<HTMLElement>('.oc-root') ?? root;
  host.focus();
  host.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  const read = () => root.querySelector('.oc-mark-focused')?.getAttribute('data-key') ?? null;
  const before = read();
  expect(before).not.toBeNull();
  return () => expect(read()).toBe(before);
}

/** Sort by age and move the focused cell down; returns a check that both remain. */
function sortAndFocusTable(root: HTMLElement) {
  root.querySelector<HTMLElement>('[data-sort-column="age"]')?.click();
  const body = root.querySelector<HTMLElement>('tbody');
  body?.focus();
  body?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  const read = () => ({
    sort: root.querySelector('th[data-column="age"]')?.getAttribute('aria-sort'),
    cell: root.querySelector('.oc-table-cell-focus')?.textContent ?? null,
  });
  const before = read();
  expect(before.sort).toBe('ascending');
  expect(before.cell).not.toBeNull();
  return () => expect(read()).toEqual(before);
}

function mountComposable(use: (options: Options) => { containerRef: unknown }, options: Options) {
  const Host = defineComponent({
    setup() {
      const { containerRef } = use(options);
      return () => h('div', { ref: containerRef as never });
    },
  });
  return mount(Host, { attachTo: document.body });
}

const composables = [
  {
    name: 'useChart',
    use: (options: Options) => useChart(ref(chartSpec), options as never),
    engage: focusChartMark,
  },
  {
    name: 'useTable',
    use: (options: Options) => useTable(ref(tableSpec), options as never),
    engage: sortAndFocusTable,
  },
];

describe.each(composables)('$name', ({ use, engage }) => {
  it('keeps reader state while diagnostic handlers come and go', async () => {
    const warnings: string[] = [];
    const options = reactive<Options>({
      theme: breaking({}),
      onWarn: (message) => warnings.push(message),
    });
    // The composables follow the reactive options object itself.
    const wrapper = mountComposable(use, options);
    await flushPromises();
    const stillReading = engage(wrapper.element as HTMLElement);
    await cycleHandlers(options, warnings, stillReading);
    wrapper.unmount();
  });
});

function corpus(kind: string): VizSpec {
  const row = (fixtures as unknown as Array<{ spec: Record<string, unknown> }>).find(
    ({ spec }) => spec.type === kind,
  );
  if (!row) throw new Error(`Missing verification input for ${kind}`);
  return { ...row.spec, animation: false } as unknown as VizSpec;
}

describe('Visualization', () => {
  it('keeps the routed child and its focus while diagnostic handlers come and go', async () => {
    const warnings: string[] = [];
    const options = reactive<Options>({
      theme: breaking({}),
      onWarn: (message) => warnings.push(message),
    });
    const spec = corpus('sankey');
    const Host = defineComponent({
      setup: () => () => h(Visualization, { spec, ...options }),
    });
    const wrapper = mount(Host, { attachTo: document.body });
    await flushPromises();
    const marks = wrapper.element.querySelectorAll<HTMLElement>('[data-navigation-key]');
    expect(marks.length).toBeGreaterThan(1);
    marks[1].focus();
    const key = marks[1].getAttribute('data-navigation-key');
    await cycleHandlers(options, warnings, () =>
      expect(document.activeElement?.getAttribute('data-navigation-key')).toBe(key),
    );
    wrapper.unmount();
  });
});

describe('useTable entrance across a recreation', () => {
  type Entering = { hasEntered: () => boolean };

  /** Mounts an animated table whose watermark option, a creation option, can change. */
  async function mountAnimated() {
    const fake = createFakeObserver();
    setObserverFactory(fake.factory);
    const layout = stubPageLayout();
    // Restored even when a case fails, so the fakes never reach the next file's mounts.
    onTestFinished(() => {
      setObserverFactory(null);
      layout.mockRestore();
    });
    const options = reactive<Options>({ watermark: true });
    let table: { value: Entering | null } = { value: null };
    const Host = defineComponent({
      setup() {
        const { animation: _off, ...animated } = tableSpec;
        const result = useTable(ref(animated as TableSpec), options as never);
        table = result.table as unknown as typeof table;
        return () => h('div', { ref: result.containerRef });
      },
    });
    const wrapper = mount(Host, { attachTo: document.body });
    onTestFinished(() => wrapper.unmount());
    await flushPromises();
    const animating = () =>
      [...wrapper.element.querySelectorAll('*')].some((el) => el.classList.contains('oc-animate'));
    return {
      options,
      table: () => table.value as Entering,
      animating,
      seeEverything: () => {
        for (const element of [...fake.observed]) fake.fire(element, 1, 400);
      },
    };
  }

  it('keeps a waiting entrance armed on the replacement', async () => {
    const view = await mountAnimated();
    const first = view.table();
    expect(first.hasEntered()).toBe(false);

    view.options.watermark = false;
    await flushPromises();
    expect(view.table()).not.toBe(first);
    expect(view.table().hasEntered()).toBe(false);
    expect(view.animating()).toBe(true);

    view.seeEverything();
    expect(view.table().hasEntered()).toBe(true);
  });

  it('does not replay a completed entrance on the replacement', async () => {
    const view = await mountAnimated();
    view.seeEverything();
    const first = view.table();
    expect(first.hasEntered()).toBe(true);

    view.options.watermark = false;
    await flushPromises();
    expect(view.table()).not.toBe(first);
    expect(view.table().hasEntered()).toBe(true);
    expect(view.animating()).toBe(false);
  });
});

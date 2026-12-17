/**
 * The three hooks run the same update decision as the components: useChart publishes the
 * layout the chart last committed, useTable pushes controlled state in place, and useGraph
 * restyles the live graph. Each case checks what the reader sees.
 */
import type { ChartSpec, GraphSpec, TableSpec } from '@opendata-ai/openchart-core';
import type { TableState } from '@opendata-ai/openchart-vanilla';
import { render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixtures from '../../../../scripts/verification/inputs.json';
import {
  createFakeObserver,
  stubPageLayout,
} from '../../../vanilla/src/__test-fixtures__/visibility';
import { setObserverFactory } from '../../../vanilla/src/visibility';
import ChartHookHarness from './ChartHookHarness.svelte';
import GraphHookHarness from './GraphHookHarness.svelte';
import TableHookHarness from './TableHookHarness.svelte';

type Spec = Record<string, unknown> & { chrome?: Record<string, unknown> };

function corpus<T>(id: string): T {
  const row = (fixtures as unknown as Array<{ id: string; spec: Spec }>).find((r) => r.id === id);
  if (!row) throw new Error(`Verification input "${id}" is missing from inputs.json`);
  return { ...row.spec, animation: false } as T;
}

const bars = corpus<ChartSpec>('comparison/bar-basic');
const typo = { ...bars, mark: 'barr' } as unknown as ChartSpec;
const titled = (title: number) => ({ chrome: { title: { fontSize: title } } });

/** The width every element reports, so a resize can change it. */
let hostWidth = 640;
const fontsDescriptor = Object.getOwnPropertyDescriptor(document, 'fonts');

beforeEach(() => {
  hostWidth = 640;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () =>
      ({
        width: hostWidth,
        height: 420,
        top: 0,
        left: 0,
        right: hostWidth,
        bottom: 420,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  if (fontsDescriptor) Object.defineProperty(document, 'fonts', fontsDescriptor);
  else Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
});

describe('useChart layout publication', () => {
  function mountChart(props: Record<string, unknown> = {}) {
    const view = render(ChartHookHarness, {
      props: { spec: bars, autoResize: false, ...props },
    });
    const hook = view.component.getHook();
    const shown = () => ({
      size: view.getByTestId('title-size').textContent,
      width: view.getByTestId('width').textContent,
    });
    return { view, hook, shown };
  }

  it('reads the first layout once and follows resize, CSS refresh and restyles', async () => {
    const { view, hook, shown } = mountChart();
    const chart = hook.chart!;
    expect(hook.layout).toBe(chart.layout);
    expect(shown().width).toBe('640');
    const update = vi.spyOn(chart, 'update');
    const setTheme = vi.spyOn(chart, 'setTheme');

    hostWidth = 480;
    chart.resize();
    await Promise.resolve();
    expect(hook.layout).toBe(chart.layout);
    expect(shown().width).toBe('480');

    // A publisher variable reaches the layout through refreshTheme.
    const host = view.container.querySelector<HTMLElement>('div')!;
    host.style.setProperty('--oc-title-size', '27px');
    chart.refreshTheme();
    await Promise.resolve();
    expect(shown().size).toBe('27');

    await view.rerender({ spec: bars, autoResize: false, theme: titled(33) });
    expect(shown().size).toBe('33');
    expect(hook.layout).toBe(chart.layout);

    chart.setTheme({ theme: titled(35) });
    await Promise.resolve();
    expect(shown().size).toBe('35');
    expect(hook.layout).toBe(chart.layout);

    // Publishing a layout never feeds back into the binding: the prop edit restyled once,
    // nothing updated, and the same chart stayed throughout. A redundant pass would redraw
    // the same picture, so only the work count shows it.
    expect(setTheme).toHaveBeenCalledTimes(2);
    expect(update).not.toHaveBeenCalled();
    expect(hook.chart).toBe(chart);
  });

  it('publishes the layout after a webfont finishes loading', async () => {
    let loaded = () => {};
    const ready = new Promise<void>((resolve) => {
      loaded = resolve;
    });
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { check: (font: string) => !font.includes('LateFace'), ready },
    });
    const { view, hook } = mountChart();
    const chart = hook.chart!;

    await view.rerender({
      spec: bars,
      autoResize: false,
      theme: { fonts: { family: 'LateFace' } },
    });
    const beforeLoad = hook.layout;
    expect(beforeLoad?.theme.fonts.family).toContain('LateFace');

    loaded();
    await ready;
    await Promise.resolve();
    expect(hook.layout).not.toBe(beforeLoad);
    expect(hook.layout).toBe(chart.layout);
    expect(hook.chart).toBe(chart);
  });

  it('keeps the committed layout through a rejected change, then applies the retry', async () => {
    const { view, hook, shown } = mountChart({ theme: titled(30) });
    const chart = hook.chart!;
    const committed = hook.layout;

    await expect(
      view.rerender({ spec: typo, autoResize: false, theme: titled(30) }),
    ).rejects.toThrow(/^Invalid spec:/);
    expect(hook.chart).toBe(chart);
    expect(hook.layout).toBe(committed);
    expect(shown().size).toBe('30');

    // Unchanged rejected draft plus a new theme: the accepted chart restyles.
    await view.rerender({ spec: { ...typo }, autoResize: false, theme: titled(38) });
    expect(shown().size).toBe('38');
    expect(hook.layout).toBe(chart.layout);

    await view.rerender({
      spec: { ...bars, chrome: { title: 'Retried headline' } },
      autoResize: false,
      theme: titled(38),
    });
    expect(hook.layout?.chrome.title?.text).toBe('Retried headline');
    expect(hook.chart).toBe(chart);
  });

  it('reads the new chart layout on recreation, ignores the old chart, and clears on teardown', async () => {
    const { view, hook, shown } = mountChart({ theme: titled(30) });
    const first = hook.chart!;

    await view.rerender({ spec: bars, autoResize: false, renderer: 'svg', theme: titled(34) });
    const second = hook.chart!;
    expect(second).not.toBe(first);
    expect(hook.layout).toBe(second.layout);
    expect(shown().size).toBe('34');

    // The replaced chart is gone; nothing it does reaches the hook, while the live one does.
    hostWidth = 480;
    first.resize();
    await Promise.resolve();
    expect(hook.layout).toBe(second.layout);
    expect(shown().width).toBe('640');
    second.resize();
    await Promise.resolve();
    expect(hook.layout).toBe(second.layout);
    expect(shown().width).toBe('480');

    view.unmount();
    expect(hook.chart).toBeNull();
    expect(hook.layout).toBeNull();
    expect(second.layout).toBeDefined();
  });
});

describe('useTable controlled state', () => {
  const table = corpus<TableSpec>('tables/basic');

  function mountTable(props: Record<string, unknown> = {}) {
    const view = render(TableHookHarness, { props: { spec: table, autoResize: false, ...props } });
    const root = view.container;
    const body = root.querySelector<HTMLElement>('tbody')!;
    body.focus();
    body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const focused = () => root.querySelector('.oc-table-cell-focus')?.textContent ?? null;
    return { view, root, focused, hook: view.component.getHook() };
  }

  it('applies controlled sort, search and page in place without losing the focused cell', async () => {
    const reported: TableState[] = [];
    const onStateChange = (state: TableState) => reported.push(state);
    const { view, root, focused, hook } = mountTable({ onStateChange });
    const live = hook.table;
    expect(focused()).toBe('China');

    const sort = { column: 'population', direction: 'desc' as const };
    await view.rerender({
      spec: table,
      autoResize: false,
      onStateChange,
      externalState: { sort, search: '', page: 0 },
    });
    expect(root.querySelector('th[data-column="population"]')?.getAttribute('aria-sort')).toBe(
      'descending',
    );
    expect(focused()).toBe('China');
    expect(hook.state).toEqual({ sort, search: '', page: 0 });

    await view.rerender({
      spec: table,
      autoResize: false,
      onStateChange,
      externalState: { sort, search: '', page: 1 },
    });
    expect(hook.state).toEqual({ sort, search: '', page: 1 });
    expect(focused()).toBe('United Kingdom');

    await view.rerender({
      spec: table,
      autoResize: false,
      onStateChange,
      externalState: { sort, search: 'an', page: 0 },
    });
    const filtered = { sort, search: 'an', page: 0 };
    expect(hook.state).toEqual(filtered);
    expect(focused()).toBe('Japan');
    expect(JSON.parse(view.getByTestId('state').textContent ?? '{}')).toEqual(filtered);
    // Pushed state is not a reader action, so nothing was reported back.
    expect(reported).toEqual([]);

    // A reader's sort is reported once, and the hook's state follows it.
    root.querySelector<HTMLElement>('[data-sort-column="country"]')!.click();
    await tick();
    const resorted = { sort: { column: 'country', direction: 'asc' }, search: 'an', page: 0 };
    expect(reported).toEqual([resorted]);
    expect(hook.state).toEqual(resorted);
    expect(JSON.parse(view.getByTestId('state').textContent ?? '{}')).toEqual(resorted);
    expect(hook.table).toBe(live);
  });

  it('selects a column through the cue and keeps the focused cell', async () => {
    const column = { type: 'column', key: 'population', index: 1 } as const;
    const { view, root, focused, hook } = mountTable({ interaction: 'select' });
    const live = hook.table;
    expect(focused()).toBe('China');
    const selected = () =>
      [...root.querySelectorAll('thead th')].findIndex((th) => th.hasAttribute('data-selected'));

    await view.rerender({
      spec: table,
      autoResize: false,
      interaction: 'select',
      selectedElement: column,
    });
    expect(selected()).toBe(1);
    expect(focused()).toBe('China');

    await view.rerender({
      spec: table,
      autoResize: false,
      interaction: 'select',
      selectedElement: null,
    });
    expect(selected()).toBe(-1);
    expect(hook.table).toBe(live);
  });

  it('rejects a malformed table, keeps the live one and clears on teardown', async () => {
    const { view, hook, focused } = mountTable();
    const live = hook.table;
    const cell = focused();

    await expect(
      view.rerender({ spec: { ...table, columns: 'country' } as never, autoResize: false }),
    ).rejects.toThrow(/^Invalid spec:/);
    expect(hook.table).toBe(live);
    expect(focused()).toBe(cell);

    // Svelte detaches only the harness; the table removes its own wrapper on destroy.
    const wrapper = view.container.querySelector('.oc-table-wrapper')!;
    view.unmount();
    expect(hook.table).toBeNull();
    expect(wrapper.parentNode).toBeNull();
  });
});

describe('useTable entrance handoff', () => {
  const table = { ...corpus<TableSpec>('tables/basic'), animation: undefined } as TableSpec;
  let fake: ReturnType<typeof createFakeObserver>;
  let page: ReturnType<typeof stubPageLayout>;

  beforeEach(() => {
    fake = createFakeObserver();
    setObserverFactory(fake.factory);
    page = stubPageLayout();
  });

  afterEach(() => {
    setObserverFactory(null);
    page.mockRestore();
  });

  const wrapper = (root: Element) => root.querySelector<HTMLElement>('.oc-table-wrapper')!;

  it('keeps a waiting entrance across a recreation and skips a played one', async () => {
    const view = render(TableHookHarness, {
      props: { spec: table, autoResize: false, interaction: 'read' },
    });
    const hook = view.component.getHook();
    const first = wrapper(view.container);
    expect(first.classList.contains('oc-animate')).toBe(true);

    await view.rerender({ spec: table, autoResize: false, interaction: 'select' });
    const second = wrapper(view.container);
    expect(second).not.toBe(first);
    expect(second.classList.contains('oc-animate')).toBe(true);
    const replaced = hook.table;

    fake.fire(view.container.querySelector('div')!, 1, 400);
    await view.rerender({ spec: table, autoResize: false, interaction: 'read' });
    expect(wrapper(view.container)).not.toBe(second);
    expect(hook.table).not.toBe(replaced);
    expect(wrapper(view.container).classList.contains('oc-animate')).toBe(false);
  });
});

describe('useGraph', () => {
  const graph = corpus<GraphSpec>('flow/graph-basic');
  /** The title size the graph's theme scope sets above its HTML title. */
  const titleSize = (root: Element) =>
    root
      .querySelector<HTMLElement>('.oc-graph-wrapper')
      ?.style.getPropertyValue('--_oc-title-size')
      .trim();

  it('restyles the live graph, keeps its selection through a rejection, and destroys on teardown', async () => {
    const view = render(GraphHookHarness, {
      props: { spec: graph, autoResize: false, theme: titled(30) },
    });
    const hook = view.component.getHook();
    const canvas = view.container.querySelector('canvas');
    expect(canvas).not.toBeNull();
    expect(titleSize(view.container)).toBe('30px');
    hook.selectNode('Mia');
    expect(hook.getSelectedNodes()).toEqual(['Mia']);

    await view.rerender({ spec: graph, autoResize: false, theme: titled(36) });
    expect(view.container.querySelector('canvas')).toBe(canvas);
    expect(titleSize(view.container)).toBe('36px');
    expect(hook.getSelectedNodes()).toEqual(['Mia']);

    await expect(
      view.rerender({
        spec: { ...graph, nodes: null } as never,
        autoResize: false,
        theme: titled(36),
      }),
    ).rejects.toThrow(/^Invalid spec:/);
    expect(view.container.querySelector('canvas')).toBe(canvas);
    expect(hook.getSelectedNodes()).toEqual(['Mia']);

    // Svelte detaches only the harness; the graph removes its own wrapper on destroy.
    const wrapper = view.container.querySelector('.oc-graph-wrapper')!;
    view.unmount();
    expect(wrapper.parentNode).toBeNull();
    expect(hook.getSelectedNodes()).toEqual([]);
  });
});

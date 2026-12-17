/**
 * Sequences of prop changes through the Vue chart wrappers and composables: controlled
 * highlight release and clear, entrance status across recreation, companion rebinding, the
 * committed layout `useChart` publishes, and `useTable` restyles that keep reader state.
 */
import type { ChartLayout, ChartSpec, TableSpec } from '@opendata-ai/openchart-core';
import type { ChartInstance, TableInstance } from '@opendata-ai/openchart-vanilla';
import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, reactive, ref, shallowRef } from 'vue';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import fixtures from '../../../../scripts/verification/inputs.json';
import {
  createFakeObserver,
  stubPageLayout,
} from '../../../vanilla/src/__test-fixtures__/visibility';
import { setObserverFactory } from '../../../vanilla/src/visibility';
import { Chart } from '../Chart';
import { type UseChartOptions, useChart } from '../composables/useChart';
import { useTable } from '../composables/useTable';

const MUTED = '#d4d4d8';

/** Two series, authored to highlight q. Animated specs keep the default entrance. */
function bars(title: string, animated = false): ChartSpec {
  return {
    mark: 'bar',
    ...(animated ? {} : { animation: false }),
    chrome: { title },
    data: [
      { x: 'A', y: 1, s: 'p' },
      { x: 'B', y: 2, s: 'q' },
    ],
    encoding: {
      x: { field: 'x', type: 'nominal' },
      y: { field: 'y', type: 'quantitative' },
      color: { field: 's', type: 'nominal', highlight: ['q'] },
    },
  };
}

/** The series drawn muted, as a reader sees them. */
function muted(root: Element): string[] {
  return [...root.querySelectorAll<SVGGElement>('.oc-mark-rect')]
    .filter((group) => group.querySelector('path')?.getAttribute('fill') === MUTED)
    .map((group) => group.getAttribute('data-series') ?? '')
    .sort();
}

function title(root: Element): string | null {
  return root.querySelector('.oc-title')?.textContent ?? null;
}

type ChartHandle = { instance: ChartInstance | null };

/** Whether an entrance is armed or playing: the chart root carries `oc-animate`. */
function animating(root: Element): boolean {
  // classList, because happy-dom doesn't match class selectors on SVG roots.
  return [...root.querySelectorAll('svg')].some((svg) => svg.classList.contains('oc-animate'));
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('Chart controlled highlight', () => {
  it('releases control when removed and clears once when null', async () => {
    const view = mount(Chart, {
      props: { spec: bars('One'), highlight: ['p'], autoResize: false },
      attachTo: document.body,
    });
    await flushPromises();
    expect(muted(view.element)).toEqual(['q']);

    // Removing the prop issues nothing; the drawing stays until the spec speaks again.
    await view.setProps({ highlight: undefined });
    expect(muted(view.element)).toEqual(['q']);
    await view.setProps({ spec: bars('Two') });
    expect(muted(view.element)).toEqual(['p']);

    await view.setProps({ highlight: null });
    expect(muted(view.element)).toEqual([]);
    // The clear was sent once, so the next spec update brings the authored highlight back.
    await view.setProps({ spec: bars('Three') });
    expect(title(view.element)).toBe('Three');
    expect(muted(view.element)).toEqual(['p']);
    view.unmount();
  });
});

describe('Chart entrance across a structural recreation', () => {
  let fake: ReturnType<typeof createFakeObserver>;
  let layout: ReturnType<typeof stubPageLayout>;

  beforeEach(() => {
    fake = createFakeObserver();
    setObserverFactory(fake.factory);
    layout = stubPageLayout();
  });

  afterEach(() => {
    setObserverFactory(null);
    layout.mockRestore();
  });

  it('keeps a waiting entrance armed on the new chart and plays it when seen', async () => {
    const view = mount(Chart, {
      props: { spec: bars('Waiting', true), autoResize: false },
      attachTo: document.body,
    });
    await flushPromises();
    const handle = view.vm as unknown as ChartHandle;
    const first = handle.instance;
    expect(animating(view.element)).toBe(true);

    await view.setProps({ renderer: 'svg' });
    expect(handle.instance).not.toBe(first);
    expect(handle.instance?.hasEntered()).toBe(false);
    expect(animating(view.element)).toBe(true);

    fake.fire(view.element, 1, 400);
    expect(handle.instance?.hasEntered()).toBe(true);
    view.unmount();
  });

  it('does not replay a completed entrance on the new chart', async () => {
    const view = mount(Chart, {
      props: { spec: bars('Played', true), autoResize: false },
      attachTo: document.body,
    });
    await flushPromises();
    fake.fire(view.element, 1, 400);
    const handle = view.vm as unknown as ChartHandle;
    const first = handle.instance;
    expect(first?.hasEntered()).toBe(true);

    await view.setProps({ selectionColor: '#336699' });
    expect(handle.instance).not.toBe(first);
    expect(animating(view.element)).toBe(false);
    expect(handle.instance?.hasEntered()).toBe(true);
    view.unmount();
  });
});

describe('Chart companion rebinding', () => {
  it('keeps the player and its step for an equivalent companion, and replaces a changed one', async () => {
    const manual = () => ({ ...sequence(), start: 'manual' as const });
    const view = mount(Chart, {
      props: { spec: rates(), sequence: chartSequence(manual()), autoResize: false },
      attachTo: document.body,
    });
    await flushPromises();
    const handle = view.vm as unknown as ChartHandle;
    const player = handle.instance!.sequence!;
    player.goTo('zoom');
    expect(view.element.textContent).toContain('April low');

    await view.setProps({ sequence: chartSequence(manual()) });
    expect(handle.instance!.sequence).toBe(player);
    expect(view.element.textContent).toContain('April low');

    const changed = manual();
    changed.annotations = changed.annotations?.map((note) =>
      note.id === 'low' ? { ...note, text: 'April trough' } : note,
    );
    await view.setProps({ sequence: chartSequence(changed) });
    expect(handle.instance!.sequence).not.toBe(player);
    expect(player.play()).toMatchObject({ ok: false, diagnostics: [{ code: 'disposed' }] });
    handle.instance!.sequence!.goTo('zoom');
    expect(view.element.textContent).toContain('April trough');
    view.unmount();
  });
});

describe('useChart layout publication', () => {
  function mountHook(spec: ChartSpec, options: UseChartOptions) {
    const specRef = shallowRef(spec);
    const reactiveOptions = reactive(options);
    const renders = { count: 0 };
    const Hook = defineComponent({
      setup(_, { expose }) {
        const { containerRef, chart, layout } = useChart(specRef, reactiveOptions);
        expose({ chart, layout });
        return () => {
          renders.count++;
          // Rendering from the layout, as a host positioning its own labels would.
          return h('div', [
            h('div', { ref: containerRef }),
            h('output', layout.value?.chrome.title?.style.fontSize ?? ''),
          ]);
        };
      },
    });
    const view = mount(Hook, {
      attachTo: document.body,
      global: { config: { errorHandler: (error) => errors.push(error) } },
    });
    const errors: unknown[] = [];
    const exposed = view.vm as unknown as {
      chart: ChartInstance | null;
      layout: ChartLayout | null;
    };
    return { view, specRef, options: reactiveOptions, exposed, renders, errors };
  }

  function drawnTitleSize(root: Element): string | undefined {
    return root.querySelector<SVGElement>('.oc-title')?.style.fontSize;
  }

  it('follows setTheme and resize called directly on the instance', async () => {
    const { view, exposed } = mountHook(bars('Layout'), { autoResize: false });
    await flushPromises();
    expect(exposed.layout?.chrome.title?.style.fontSize).toBe(
      Number.parseFloat(drawnTitleSize(view.element) ?? ''),
    );

    exposed.chart!.setTheme({ theme: { fonts: { sizes: { title: 40 } } } });
    await nextTick();
    expect(exposed.layout).toBe(exposed.chart!.layout);
    expect(exposed.layout?.chrome.title?.style.fontSize).toBe(40);
    expect(view.element.querySelector('output')?.textContent).toBe('40');
    expect(drawnTitleSize(view.element)).toBe('40px');

    const size = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, 0, 350, 420));
    try {
      exposed.chart!.resize();
      await nextTick();
      expect(exposed.layout?.dimensions.width).toBe(350);
      expect(exposed.layout).toBe(exposed.chart!.layout);
    } finally {
      size.mockRestore();
    }
    view.unmount();
  });

  it('keeps the last layout after a rejected update and publishes the corrected one', async () => {
    const { view, specRef, exposed, errors } = mountHook(bars('Kept'), { autoResize: false });
    await flushPromises();
    const kept = exposed.layout;

    specRef.value = {
      ...bars('Rejected'),
      chrome: { title: 'Rejected', subtitel: 'typo' },
    } as unknown as ChartSpec;
    await flushPromises();
    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toContain('/chrome/subtitel');
    expect(exposed.layout).toBe(kept);
    expect(title(view.element)).toBe('Kept');

    specRef.value = bars('Corrected');
    await flushPromises();
    expect(exposed.layout).toBe(exposed.chart!.layout);
    expect(exposed.layout?.chrome.title?.text).toBe('Corrected');
    view.unmount();
  });

  it('ignores layouts from a chart it replaced', async () => {
    const { view, options, exposed } = mountHook(bars('Replaced'), { autoResize: false });
    await flushPromises();
    const replaced = exposed.chart!;

    options.renderer = 'svg';
    await flushPromises();
    const current = exposed.layout;
    expect(exposed.chart).not.toBe(replaced);

    replaced.setTheme({ theme: { fonts: { sizes: { title: 44 } } } });
    await nextTick();
    expect(exposed.layout).toBe(current);
    expect(view.element.querySelector('output')?.textContent).toBe('26');

    // The same restyle on the live chart is published.
    exposed.chart!.setTheme({ theme: { fonts: { sizes: { title: 44 } } } });
    await nextTick();
    expect(exposed.layout).toBe(exposed.chart!.layout);
    expect(view.element.querySelector('output')?.textContent).toBe('44');
    view.unmount();
  });

  it('publishes the new chart after a recreation and settles without a render loop', async () => {
    const { view, options, exposed, renders } = mountHook(bars('Swap'), { autoResize: false });
    await flushPromises();
    const first = exposed.chart;

    options.renderer = 'svg';
    await flushPromises();
    const second = exposed.chart;
    expect(second).not.toBe(first);
    expect(exposed.layout).toBe(second?.layout);

    const settled = renders.count;
    await flushPromises();
    expect(renders.count).toBe(settled);

    view.unmount();
    expect(exposed.chart).toBeNull();
    expect(exposed.layout).toBeNull();
  });
});

describe('useTable', () => {
  const tableSpec = (title: string): TableSpec => {
    const row = (fixtures as unknown as Array<{ id: string; spec: TableSpec }>).find(
      (r) => r.id === 'tables/basic',
    );
    if (!row) throw new Error('tables/basic is missing from inputs.json');
    return { ...structuredClone(row.spec), animation: false, chrome: { title } } as TableSpec;
  };

  it('restyles in place and keeps sort and the focused cell through theme and spec changes', async () => {
    const specRef = ref(tableSpec('Cities'));
    const options = reactive<{ theme?: { fonts: { sizes: { title: number } } } }>({});
    const Hook = defineComponent({
      setup(_, { expose }) {
        const { containerRef, table, state } = useTable(specRef, options);
        expose({ table, state });
        return () => h('div', { ref: containerRef });
      },
    });
    const view = mount(Hook, { attachTo: document.body });
    await flushPromises();
    const exposed = view.vm as unknown as {
      table: TableInstance | null;
      state: { sort: unknown };
    };
    const instance = exposed.table;
    const root = view.element as HTMLElement;
    root.querySelector<HTMLElement>('[data-sort-column="population"]')?.click();
    const body = root.querySelector<HTMLElement>('tbody')!;
    body.focus();
    body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const focused = root.querySelector('.oc-table-cell-focus')?.textContent;
    expect(focused).toBe('South Korea');
    const sorted = { column: 'population', direction: 'asc' };
    expect(exposed.state.sort).toEqual(sorted);

    options.theme = { fonts: { sizes: { title: 29 } } };
    await flushPromises();
    expect(exposed.table).toBe(instance);
    expect(
      root
        .querySelector<HTMLElement>('.oc-table-wrapper')
        ?.style.getPropertyValue('--_oc-title-size'),
    ).toBe('29px');

    specRef.value = tableSpec('Cities, revised');
    await flushPromises();
    expect(exposed.table).toBe(instance);
    expect(root.querySelector('.oc-table-title')?.textContent).toBe('Cities, revised');
    expect(root.querySelector('th[data-column="population"]')?.getAttribute('aria-sort')).not.toBe(
      'none',
    );
    expect(exposed.state.sort).toEqual(sorted);
    expect(root.querySelector('.oc-table-cell-focus')?.textContent).toBe(focused);
    view.unmount();
  });
});

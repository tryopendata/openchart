/**
 * Chart sequences through the Vue wrappers: real player lifetimes in the Chart component and
 * useChart composable, restyles that keep the active step, and diagnostics routed through
 * Visualization.
 */
import type { ChartSpec, SequenceDiagnostic, TableSpec } from '@opendata-ai/openchart-core';
import type { ChartInstance } from '@opendata-ai/openchart-vanilla';
import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { flushPromises, mount } from '@vue/test-utils';
import { expect, it, onTestFinished, vi } from 'vitest';
import {
  defineComponent,
  h,
  nextTick,
  reactive,
  ref,
  shallowRef,
  toRef,
  triggerRef,
  watch,
} from 'vue';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import { Chart } from '../Chart';
import { type UseChartOptions, useChart } from '../composables/useChart';
import { Visualization } from '../Visualization';

type Props = {
  highlight?: string[];
  interaction?: 'select';
  spec: ChartSpec;
  selectionColor?: string;
} & UseChartOptions;

function mountChart(initial: Props, hook: boolean) {
  const props = reactive(initial);
  const Hook = defineComponent({
    setup(_, { expose }) {
      const { containerRef, chart } = useChart(toRef(props, 'spec'), props);
      const time = ref(0);
      watch(
        () => chart.value?.sequence,
        (player, _, cleanup) => {
          if (player)
            cleanup(
              player.subscribe((frame) => {
                time.value = frame.timeMs;
              }),
            );
        },
      );
      expose({
        get instance() {
          return chart.value;
        },
      });
      return () => h('div', [h('div', { ref: containerRef }), h('output', time.value)]);
    },
  });
  const view = hook
    ? mount(Hook, { attachTo: document.body })
    : mount(Chart, { props, attachTo: document.body });
  return {
    host: view.element,
    chart: () => (view.vm as unknown as { instance: ChartInstance }).instance,
    async change(patch: Partial<Props>) {
      if (!hook) return view.setProps(patch);
      Object.assign(props, patch);
      await nextTick();
    },
    unmount: () => view.unmount(),
  };
}

it.each([
  { name: 'Chart', width: 320, hook: false },
  { name: 'useChart', width: 640, hook: true },
])('$name keeps the last valid view and disposes replaced players at $width', async ({
  width,
  hook,
}) => {
  const size = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, 0, width, 420));
  onTestFinished(() => size.mockRestore());
  const binding = chartSequence({ ...sequence(), start: 'manual' });
  const problems: SequenceDiagnostic[] = [];
  const { host, chart, change, unmount } = mountChart(
    {
      spec: rates(),
      sequence: binding,
      autoResize: false,
    },
    hook,
  );
  const player = chart().sequence!;
  let current = player;
  try {
    player.goTo('zoom');
    expect(host.textContent).toContain('April low');
    await change({ onSequenceDiagnostic: (problem) => problems.push(problem) });
    await change({ darkMode: 'force' });
    expect(chart().layout.theme.isDark).toBe(true);
    expect(host.textContent).toContain('April low');

    const spec = { ...rates(true), chrome: { title: 'Revised rates' } };
    await change({ spec, sequence: chartSequence({ ...sequence(), version: 2 }) });
    expect(problems).toEqual([
      {
        code: 'invalid-sequence',
        path: 'version',
        message: 'Invalid value at version.',
        suggestion: 'Use 1.',
      },
    ]);
    expect(host.textContent).not.toContain('Revised rates');
    expect(host.textContent).toContain('April low');
    expect(player.goTo('return').ok).toBe(true);
    await change({ sequence: binding });
    expect(host.textContent).toContain('Revised rates');
    expect(player.play()).toMatchObject({ ok: false, diagnostics: [{ code: 'disposed' }] });

    const replacement = chart().sequence!;
    await change({ sequence: undefined });
    expect(chart().sequence).toBeNull();
    expect(replacement.play()).toMatchObject({ ok: false, diagnostics: [{ code: 'disposed' }] });
    await change({ sequence: binding });
    const attached = chart().sequence!;
    attached.goTo('zoom');
    expect(host.textContent).toContain('April low');

    // A renderer change must check the companion before disposing the player.
    problems.length = 0;
    const proposal = { ...rates(), chrome: { title: 'New base' } };
    const invalid = () => chartSequence({ ...sequence(), version: 2 });
    await change({ renderer: 'svg', spec: proposal, sequence: invalid() });
    await change({ sequence: invalid() });
    expect(problems).toEqual([
      expect.objectContaining({ code: 'invalid-sequence', path: 'version' }),
    ]);
    expect(host.querySelector('.oc-title')?.textContent).toBe('Revised rates');
    expect(host.textContent).toContain('April low');
    expect(attached.goTo('return').ok).toBe(true);
    await change({ sequence: binding });
    expect(host.querySelector('.oc-title')?.textContent).toBe('New base');
    expect(attached.play()).toMatchObject({ ok: false, diagnostics: [{ code: 'disposed' }] });
    current = chart().sequence!;
    current.goTo('zoom');
    expect(host.textContent).toContain('April low');
  } finally {
    unmount();
  }
  expect(current.seek(0)).toMatchObject({ ok: false, diagnostics: [{ code: 'disposed' }] });
});

it('retains controlled highlighting through a new companion, recreation and removal', async () => {
  const { chart, change, unmount } = mountChart(
    {
      spec: rates(),
      highlight: ['North'],
      sequence: chartSequence({ ...sequence(), start: 'manual' }),
      autoResize: false,
    },
    false,
  );
  const series = () => chart().layout.marks.flatMap((m) => (m.type === 'line' ? [m.key] : []));
  try {
    expect(series()).toEqual(['South', 'West', 'North']);
    await change({ sequence: chartSequence({ ...sequence(), start: 'manual' }) });
    expect(series()).toEqual(['South', 'West', 'North']);
    await change({ selectionColor: '#336699' });
    expect(series()).toEqual(['South', 'West', 'North']);
    await change({ sequence: undefined });
    expect(series()).toEqual(['South', 'West', 'North']);
  } finally {
    unmount();
  }
});

it('keeps the selected title when attaching and removing a companion', async () => {
  const { chart, change, unmount } = mountChart(
    { spec: { ...rates(), chrome: { title: 'Rates' } }, interaction: 'select', autoResize: false },
    false,
  );
  const title = { type: 'chrome', key: 'title' } as const;
  try {
    chart().select(title);
    expect(chart().getSelectedElement()).toEqual({ ...title, path: '/chrome/title' });
    await change({ sequence: chartSequence({ ...sequence(), start: 'manual' }) });
    expect(chart().getSelectedElement()).toEqual({ ...title, path: '/chrome/title' });
    await change({ sequence: undefined });
    expect(chart().getSelectedElement()).toEqual({ ...title, path: '/chrome/title' });
  } finally {
    unmount();
  }
});

it.each([
  true,
  false,
])('removes a retained binding after an invalid falsy option (hook=%s)', async (hook) => {
  const errors: SequenceDiagnostic[] = [];
  const { chart, change, unmount } = mountChart(
    {
      spec: rates(),
      sequence: chartSequence({ ...sequence(), start: 'manual' }),
      autoResize: false,
      onSequenceDiagnostic: (d) => errors.push(d),
    },
    hook,
  );
  try {
    await change({ sequence: false as unknown as UseChartOptions['sequence'] });
    expect(errors).toContainEqual(expect.objectContaining({ code: 'invalid-binding' }));
    expect(chart().sequence!.goTo('zoom').ok).toBe(true);
    await change({ sequence: undefined });
    expect(chart().sequence).toBeNull();
  } finally {
    unmount();
  }
});

it.each([
  true,
  false,
])('respects triggerRef after an in-place data edit (sequence=%s)', async (bound) => {
  const spec = shallowRef(rates());
  spec.value.data[0].metadata = 1n;
  const Host = defineComponent({
    setup() {
      const { containerRef } = useChart(spec, {
        autoResize: false,
        sequence: bound ? chartSequence({ ...sequence(), start: 'manual' }) : undefined,
      });
      return () => h('div', { ref: containerRef });
    },
  });
  const view = mount(Host, { attachTo: document.body });
  try {
    const point = () =>
      Array.from(view.element.querySelectorAll('tbody tr')).find(
        (row) => row.textContent?.includes('North') && row.textContent.includes('2024-04-01'),
      )?.textContent;
    expect(point()).toContain('42');
    spec.value.data[3].North = 44;
    triggerRef(spec);
    await nextTick();
    expect(point()).toContain('44');
  } finally {
    view.unmount();
  }
});

it('updates a subscribed clock when only its controller changes', async () => {
  const fresh = () => chartSequence({ ...sequence(), start: 'manual' });
  const { host, chart, change, unmount } = mountChart(
    { spec: rates(), sequence: fresh(), autoResize: false },
    true,
  );
  try {
    await nextTick();
    chart().sequence!.goTo('zoom');
    await nextTick();
    expect(host.querySelector('output')?.textContent).toBe('8000');
    await change({ sequence: fresh() });
    chart().sequence!.seek(3200);
    await nextTick();
    expect(host.querySelector('output')?.textContent).toBe('3200');
  } finally {
    unmount();
  }
});

it('keeps the selected zoom through a restyle and removes a binding on its own', async () => {
  const spec = rates();
  const binding = chartSequence({ ...sequence(), start: 'manual' });
  const props = { spec, sequence: binding, autoResize: false };
  const view = mount(Chart, { props, attachTo: document.body });
  await flushPromises();
  const host = view.element;
  const getChart = () => (view.vm as unknown as { instance: ChartInstance }).instance;
  const change = async (remove = false) => {
    await view.setProps({ darkMode: 'force', sequence: remove ? undefined : binding });
    await flushPromises();
  };
  const series = () =>
    Array.from(host.querySelectorAll('.oc-mark-line'), (el) => el.getAttribute('data-key'));
  try {
    const player = getChart().sequence!;
    expect(player.goTo('zoom').ok).toBe(true);
    expect(series()).toEqual(['North']);
    await change();
    expect(getChart().layout.theme.isDark).toBe(true);
    expect(series()).toEqual(['North']);
    expect(host.textContent).toContain('April low');
    await change(true);
    expect(series()).toEqual(['South', 'North', 'West']);
    expect(getChart().sequence).toBeNull();
    expect(player.seek(500).ok).toBe(false);
  } finally {
    view.unmount();
  }
});

it('reports the original path of a rejected sequence and mounts the base chart', async () => {
  const broken = sequence();
  broken.steps[2].atMs = 5500;
  const errors: SequenceDiagnostic[] = [];
  const props = {
    spec: rates(),
    sequence: chartSequence(broken),
    onSequenceDiagnostic: (d: SequenceDiagnostic) => errors.push(d),
  };
  const view = mount(Visualization, { props });
  await flushPromises();
  const host = view.element;
  try {
    expect(errors).toContainEqual(
      expect.objectContaining({ stepId: 'zoom', path: 'steps[2].atMs' }),
    );
    expect(
      Array.from(host.querySelectorAll('.oc-mark-line'), (el) => el.getAttribute('data-key')),
    ).toEqual(['South', 'North', 'West']);
  } finally {
    view.unmount();
  }
});

it('keeps the pending sequence when Visualization refuses a switch without a companion', async () => {
  const spec = rates();
  const binding = chartSequence(sequence());
  const invalid = { type: 'table', data: null } as unknown as TableSpec;
  const reports: unknown[] = [];
  const view = mount(Visualization, {
    props: { spec, sequence: binding },
    attachTo: document.body,
    global: { config: { errorHandler: (error) => reports.push(error) } },
  });
  onTestFinished(() => view.unmount());
  const clip = () => view.element.querySelector('[data-oc-plot-clip]')?.getAttribute('width');
  expect(clip()).toBe('0');
  await view.setProps({ spec: invalid, sequence: undefined });
  await view.setProps({ darkMode: 'force' });
  expect(reports).toEqual([expect.objectContaining({ message: expect.stringContaining('/data') })]);
  expect(clip()).toBe('0');
  await view.setProps({ spec });
  expect(clip()).toBeUndefined();
});

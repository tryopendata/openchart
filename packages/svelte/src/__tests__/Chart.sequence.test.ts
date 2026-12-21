/**
 * Chart sequences through the Svelte wrappers: real player lifetimes in the Chart component and
 * chart action, restyles and deep state edits that keep the active step, and diagnostics routed
 * through Visualization.
 */
import type { ChartSpec, SequenceDiagnostic, TableSpec } from '@opendata-ai/openchart-core';
import type { ChartInstance } from '@opendata-ai/openchart-vanilla';
import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import { expect, it, onTestFinished, vi } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import Chart from '../Chart.svelte';
import type { UseChartOptions } from '../composables/useChart.svelte.js';
import Visualization from '../Visualization.svelte';
import Harness from './SequenceBindingHarness.svelte';
import SequenceHook from './SequenceHook.svelte';

type Props = {
  highlight?: string[];
  interaction?: 'select';
  spec: ChartSpec;
  selectionColor?: string;
} & UseChartOptions;

function mountChart(props: Props, hook: boolean) {
  const view = hook ? render(SequenceHook, { props }) : render(Chart, { props });
  return {
    host: view.container,
    chart: () => view.component.getInstance()!,
    change(patch: Partial<Props>) {
      props = { ...props, ...patch };
      return view.rerender(props);
    },
    unmount: view.unmount,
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

it('removes a retained action binding after an invalid falsy option', async () => {
  const errors: SequenceDiagnostic[] = [];
  const { chart, change, unmount } = mountChart(
    {
      spec: rates(),
      sequence: chartSequence({ ...sequence(), start: 'manual' }),
      autoResize: false,
      onSequenceDiagnostic: (d) => errors.push(d),
    },
    true,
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

it('updates a subscribed clock when only its controller changes', async () => {
  const fresh = () => chartSequence({ ...sequence(), start: 'manual' });
  const { host, chart, change, unmount } = mountChart(
    { spec: rates(), sequence: fresh(), autoResize: false },
    true,
  );
  try {
    await tick();
    chart().sequence!.goTo('zoom');
    await tick();
    expect(host.querySelector('output')?.textContent).toBe('8000');
    await change({ sequence: fresh() });
    chart().sequence!.seek(3200);
    await tick();
    expect(host.querySelector('output')?.textContent).toBe('3200');
  } finally {
    unmount();
  }
});

it('keeps the selected zoom through a restyle and removes a binding on its own', async () => {
  const spec = rates();
  const binding = chartSequence({ ...sequence(), start: 'manual' });
  const props = { spec, sequence: binding, autoResize: false };
  const view = render(Chart, { props });
  const host = view.container;
  const getChart = () =>
    (view.component as unknown as { getInstance(): ChartInstance }).getInstance();
  const change = async (remove = false) =>
    view.rerender({ ...props, darkMode: 'force', sequence: remove ? undefined : binding });
  await waitFor(() => expect(host.querySelector('svg')).not.toBeNull());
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

it('keeps the zoom when deep state is reassigned with the same binding and a new theme', async () => {
  const view = render(Harness, {
    props: { spec: rates(), initial: chartSequence({ ...sequence(), start: 'manual' }) },
  });
  try {
    await waitFor(() => expect(view.container.querySelector('svg')).not.toBeNull());
    await fireEvent.click(view.getByText('Zoom'));
    expect(view.container.textContent).toContain('April low');
    await fireEvent.click(view.getByText('Restyle'));
    expect(
      Array.from(view.container.querySelectorAll('.oc-mark-line'), (el) =>
        el.getAttribute('data-key'),
      ),
    ).toEqual(['North']);
    expect(view.container.textContent).toContain('April low');
  } finally {
    view.unmount();
  }
});

it('retains a stable controlled highlight through recreation and binding removal', async () => {
  const base = rates();
  const view = render(Harness, {
    props: {
      spec: { ...base, data: { values: base.data } },
      initial: chartSequence({ ...sequence(), start: 'manual' }),
    },
  });
  try {
    const order = () =>
      Array.from(view.container.querySelectorAll('.oc-mark-line'), (el) =>
        el.getAttribute('data-key'),
      );
    await waitFor(() => expect(order()).toEqual(['South', 'West', 'North']));
    await fireEvent.click(view.getByText('Recreate'));
    expect(order()).toEqual(['South', 'West', 'North']);
    await fireEvent.click(view.getByText('Remove'));
    expect(order()).toEqual(['South', 'West', 'North']);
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
  const view = render(Visualization, { props });
  const host = view.container;
  try {
    await waitFor(() => expect(host.querySelector('svg')).not.toBeNull());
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
  const view = render(Visualization, { props: { spec, sequence: binding } });
  const clip = () => view.container.querySelector('[data-oc-plot-clip]')?.getAttribute('width');
  expect(clip()).toBe('0');
  await expect(view.rerender({ spec: invalid, sequence: undefined })).rejects.toThrow('/data');
  await view.rerender({ spec: invalid, sequence: undefined, darkMode: 'force' });
  expect(clip()).toBe('0');
  await view.rerender({ spec, sequence: undefined });
  expect(clip()).toBeUndefined();
});

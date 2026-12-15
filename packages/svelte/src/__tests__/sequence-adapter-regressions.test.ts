/** Exercise real sequence lifetimes through the Svelte component and action. */
import type { ChartSpec, SequenceDiagnostic } from '@opendata-ai/openchart-core';
import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { expect, it, onTestFinished, vi } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import Chart from '../Chart.svelte';
import type { UseChartOptions } from '../composables/useChart.svelte.js';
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

    await change(hook ? { renderer: 'svg' } : { selectionColor: '#336699' });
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

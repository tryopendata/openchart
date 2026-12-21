/**
 * Chart sequences through the React wrappers: real player lifetimes in the Chart component and
 * useChart hook, restyles that keep the active step, and diagnostics routed through Visualization.
 */
import type { ChartSpec, SequenceDiagnostic, TableSpec } from '@opendata-ai/openchart-core';
import {
  type ChartSequenceController,
  chartSequence,
} from '@opendata-ai/openchart-vanilla/sequence';
import { render, waitFor } from '@testing-library/react';
import { createRef, StrictMode, useEffect, useImperativeHandle, useState } from 'react';
import { expect, it, onTestFinished, vi } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import { Chart, type ChartHandle } from '../Chart';
import { type UseChartOptions, type UseChartReturn, useChart } from '../hooks';
import { Visualization } from '../Visualization';

type Props = {
  highlight?: string[];
  interaction?: 'select';
  spec: ChartSpec;
  selectionColor?: string;
} & UseChartOptions;

function mountChart(props: Props, hook: boolean) {
  const ref = createRef<ChartHandle>();
  const api = createRef<UseChartReturn>();
  function Hook({ spec, ...options }: Props) {
    const chart = useChart(spec, options);
    useImperativeHandle(api, () => chart);
    return <div ref={chart.ref} />;
  }
  const tree = () => (
    <StrictMode>{hook ? <Hook {...props} /> : <Chart ref={ref} {...props} />}</StrictMode>
  );
  const view = render(tree());
  return {
    host: view.container,
    chart: () => (hook ? api.current!.chart! : ref.current!.instance!),
    change(patch: Partial<Props>) {
      props = { ...props, ...patch };
      view.rerender(tree());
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

it('stops interrupted playback before the StrictMode remount takes over', () => {
  const spec = rates();
  const binding = chartSequence({ ...sequence(), start: 'manual' });
  const ref = createRef<ChartHandle>();
  const players: ChartSequenceController[] = [];
  function Host() {
    useEffect(() => {
      const player = ref.current!.instance!.sequence!;
      player.play();
      players.push(player);
    }, []);
    return <Chart ref={ref} spec={spec} sequence={binding} autoResize={false} />;
  }

  const view = render(
    <StrictMode>
      <Host />
    </StrictMode>,
  );
  expect(players[0].seek(0)).toMatchObject({ ok: false, diagnostics: [{ code: 'disposed' }] });
  players[1].goTo('zoom');
  expect(view.container.textContent).toContain('April low');
  view.unmount();
  expect(players[1].play()).toMatchObject({ ok: false, diagnostics: [{ code: 'disposed' }] });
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

it('keeps the step for an equivalent companion and publishes the base layout for a changed one', () => {
  const spec = rates();
  let active: ChartSequenceController | null | undefined;
  function Host({ binding }: { binding: UseChartOptions['sequence'] }) {
    const { chart, ref, layout } = useChart(spec, { sequence: binding, autoResize: false });
    const run = chart?.sequence;
    useEffect(() => {
      active = run;
    }, [run]);
    return (
      <>
        <div ref={ref} />
        <output>
          {layout?.marks.flatMap((m) => (m.type === 'line' ? [m.key] : [])).join(',')}
        </output>
      </>
    );
  }
  const fresh = () => chartSequence({ ...sequence(), start: 'manual' });
  const view = render(<Host binding={fresh()} />);
  try {
    const first = active!;
    first.goTo('zoom');
    view.rerender(<Host binding={fresh()} />);
    expect(active).toBe(first);
    expect(view.getByRole('status').textContent).toBe('North');
    expect(view.container.textContent).toContain('April low');

    const shorter = { ...sequence(), start: 'manual' as const };
    view.rerender(
      <Host binding={chartSequence({ ...shorter, steps: shorter.steps.slice(0, 1) })} />,
    );
    expect(active).not.toBe(first);
    expect(view.getByRole('status').textContent).toBe('South,North,West');
  } finally {
    view.unmount();
  }
});

it.each([
  false,
  true,
])('applies a companion changed in the same commit as initial layout (bound=%s)', (bound) => {
  const spec = rates();
  const next = chartSequence({ ...sequence(), start: 'manual' });
  const initial = bound
    ? chartSequence({ ...sequence(), start: 'manual', steps: sequence().steps.slice(0, 1) })
    : undefined;
  function Host() {
    const [binding, setBinding] = useState(initial);
    const { chart, ref } = useChart(spec, { sequence: binding, autoResize: false });
    useEffect(() => setBinding(next), []);
    return (
      <>
        <div ref={ref} />
        <button type="button" onClick={() => chart?.sequence?.goTo('zoom')}>
          Inspect
        </button>
      </>
    );
  }
  const view = render(<Host />);
  try {
    view.getByText('Inspect').click();
    expect(view.container.textContent).toContain('April low');
  } finally {
    view.unmount();
  }
});

it('keeps an ordinary data transition running with a stable controlled highlight', async () => {
  const spec = { ...rates(true), animation: { enter: false, update: true, exit: true } };
  const { host, chart, change, unmount } = mountChart(
    { spec, highlight: ['North'], autoResize: false },
    false,
  );
  try {
    const path = () =>
      host.querySelector('.oc-mark-line[data-key="North"] path')?.getAttribute('d');
    const start = path();
    expect(start).toMatch(/^M/);
    const next = structuredClone(spec);
    next.data[10].Rate = 70;
    await change({ spec: next });
    expect(host.querySelector('.oc-transitioning')).not.toBeNull();
    expect(path()).toEqual(start);
    expect(chart().layout.marks.flatMap((m) => (m.type === 'line' ? [m.key] : []))).toEqual([
      'South',
      'West',
      'North',
    ]);
  } finally {
    unmount();
  }
});

it('publishes the layout once per change when a render creates an equivalent inline companion', () => {
  const spec = rates();
  let attempts = 0;
  function Host() {
    if (++attempts > 20)
      throw new Error('Publishing the layout restarted the same sequence repeatedly');
    const { ref, chart } = useChart(spec, {
      autoResize: false,
      sequence: chartSequence({ ...sequence(), start: 'manual' }),
    });
    return (
      <>
        <div ref={ref} />
        <button type="button" onClick={() => chart?.sequence?.goTo('zoom')}>
          Inspect
        </button>
      </>
    );
  }
  const view = render(<Host />);
  try {
    view.getByText('Inspect').click();
    expect(view.container.textContent).toContain('April low');
  } finally {
    view.unmount();
  }
});

it('keeps the selected zoom through a restyle and removes a binding on its own', async () => {
  const spec = rates();
  const binding = chartSequence({ ...sequence(), start: 'manual' });
  const props = { spec, sequence: binding, autoResize: false };
  const ref = createRef<ChartHandle>();
  const view = render(
    <StrictMode>
      <Chart ref={ref} {...props} />
    </StrictMode>,
  );
  const host = view.container;
  const getChart = () => ref.current!.instance!;
  const change = async (remove = false) =>
    view.rerender(
      <StrictMode>
        <Chart ref={ref} {...props} darkMode="force" sequence={remove ? undefined : binding} />
      </StrictMode>,
    );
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

it('reports the original path of a rejected sequence and mounts the base chart', async () => {
  const broken = sequence();
  broken.steps[2].atMs = 5500;
  const errors: SequenceDiagnostic[] = [];
  const props = {
    spec: rates(),
    sequence: chartSequence(broken),
    onSequenceDiagnostic: (d: SequenceDiagnostic) => errors.push(d),
  };
  const view = render(<Visualization {...props} />);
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

it('keeps the pending sequence when Visualization refuses a switch without a companion', () => {
  const spec = rates();
  const binding = chartSequence(sequence());
  const invalid = { type: 'table', data: null } as unknown as TableSpec;
  const reports: string[] = [];
  const onInvalidSpec = (error: Error) => reports.push(error.message);
  const view = render(
    <Visualization spec={spec} sequence={binding} onInvalidSpec={onInvalidSpec} />,
  );
  const clip = () => view.container.querySelector('[data-oc-plot-clip]')?.getAttribute('width');
  expect(clip()).toBe('0');
  view.rerender(<Visualization spec={invalid} onInvalidSpec={onInvalidSpec} />);
  view.rerender(<Visualization spec={invalid} onInvalidSpec={onInvalidSpec} darkMode="force" />);
  expect(reports).toEqual([expect.stringContaining('/data')]);
  expect(clip()).toBe('0');
  view.rerender(<Visualization spec={spec} />);
  expect(clip()).toBeUndefined();
});

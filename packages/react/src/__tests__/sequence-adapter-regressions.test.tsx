/** Exercise real sequence lifetimes through the React component and hook. */
import type { ChartSpec, SequenceDiagnostic } from '@opendata-ai/openchart-core';
import {
  type ChartSequenceController,
  chartSequence,
} from '@opendata-ai/openchart-vanilla/sequence';
import { render } from '@testing-library/react';
import { createRef, StrictMode, useEffect, useImperativeHandle } from 'react';
import { expect, it, onTestFinished, vi } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import { Chart, type ChartHandle } from '../Chart';
import { type UseChartOptions, type UseChartReturn, useChart } from '../hooks';

type Props = { spec: ChartSpec; selectionColor?: string } & UseChartOptions;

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

import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { render, waitFor } from '@testing-library/react';
import { createRef, StrictMode } from 'react';
import { expect, it } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import { Chart, type ChartHandle } from '../Chart';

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

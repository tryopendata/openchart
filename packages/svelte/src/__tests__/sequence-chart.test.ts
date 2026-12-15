import type { ChartInstance } from '@opendata-ai/openchart-vanilla';
import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { render, waitFor } from '@testing-library/svelte';
import { expect, it } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import Chart from '../Chart.svelte';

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

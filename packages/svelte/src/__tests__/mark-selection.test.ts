/** Checks what the Svelte chart reports when a reader clicks a grouped bar. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { MountOptions } from '@opendata-ai/openchart-vanilla';
import { fireEvent, render } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';
import Chart from '../Chart.svelte';

const spec: ChartSpec = {
  mark: 'bar',
  animation: false,
  data: ['a', 'b'].flatMap((category) => [
    { category, region: 'N', value: 2 },
    { category, region: 'S', value: 3 },
  ]),
  encoding: {
    x: { field: 'category', type: 'nominal' },
    y: { field: 'value', type: 'quantitative', stack: 'group' },
    color: { field: 'region', type: 'nominal' },
  },
};

const bar = '[data-mark-id][data-key="N|a"]';
const series = { type: 'series', series: 'N', path: '/encoding/color' };
const mark = { type: 'mark', key: 'N|a', series: 'N', path: '/encoding/color' };

it('selects the whole series by default', async () => {
  const onselect = vi.fn();
  const view = render(Chart, { props: { spec, onselect } });
  await fireEvent.click(view.container.querySelector(bar)!);
  expect(onselect.mock.calls).toEqual([[series]]);
});

it('selects only the clicked bar in mark mode', async () => {
  const onselect = vi.fn();
  const view = render(Chart, { props: { spec, onselect, markSelection: 'mark' } });
  await fireEvent.click(view.container.querySelector(bar)!);
  expect(onselect.mock.calls).toEqual([[mark]]);
});

it('switches to mark selection and back when the prop is cleared', async () => {
  const onselect = vi.fn();
  const view = render(Chart, { props: { spec, onselect, markSelection: 'series' } });
  await view.rerender({ markSelection: 'mark' });
  await fireEvent.click(view.container.querySelector(bar)!);
  const cleared = null as unknown as MountOptions['markSelection'];
  await view.rerender({ markSelection: cleared });
  await fireEvent.click(view.container.querySelector(bar)!);
  expect(onselect.mock.calls).toEqual([[mark], [series]]);
});

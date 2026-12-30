/** Checks what the Vue chart reports when a reader clicks a grouped bar. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { MountOptions } from '@opendata-ai/openchart-vanilla';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { Chart } from '../Chart';

enableAutoUnmount(afterEach);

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
  const onSelect = vi.fn();
  const view = mount(Chart, { props: { spec, onSelect } });
  await view.get(bar).trigger('click');
  expect(onSelect.mock.calls).toEqual([[series]]);
});

it('selects only the clicked bar in mark mode', async () => {
  const onSelect = vi.fn();
  const view = mount(Chart, { props: { spec, onSelect, markSelection: 'mark' } });
  await view.get(bar).trigger('click');
  expect(onSelect.mock.calls).toEqual([[mark]]);
});

it('switches to mark selection and back when the prop is cleared', async () => {
  const onSelect = vi.fn();
  const view = mount(Chart, { props: { spec, onSelect, markSelection: 'series' } });
  await view.setProps({ markSelection: 'mark' });
  await view.get(bar).trigger('click');
  const cleared = null as unknown as MountOptions['markSelection'];
  await view.setProps({ markSelection: cleared });
  await view.get(bar).trigger('click');
  expect(onSelect.mock.calls).toEqual([[mark], [series]]);
});

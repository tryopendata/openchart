/** Checks what the React chart reports when a reader clicks a grouped bar. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { MountOptions } from '@opendata-ai/openchart-vanilla';
import { fireEvent, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Chart } from '../Chart';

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

it('selects the whole series by default', () => {
  const onSelect = vi.fn();
  const view = render(<Chart spec={spec} onSelect={onSelect} />);
  fireEvent.click(view.container.querySelector(bar)!);
  expect(onSelect.mock.calls).toEqual([[series]]);
});

it('selects only the clicked bar in mark mode', () => {
  const onSelect = vi.fn();
  const view = render(<Chart spec={spec} onSelect={onSelect} markSelection="mark" />);
  fireEvent.click(view.container.querySelector(bar)!);
  expect(onSelect.mock.calls).toEqual([[mark]]);
});

it('switches to mark selection and back when the prop is cleared', () => {
  const onSelect = vi.fn();
  const view = render(<Chart spec={spec} onSelect={onSelect} markSelection="series" />);
  view.rerender(<Chart spec={spec} onSelect={onSelect} markSelection="mark" />);
  fireEvent.click(view.container.querySelector(bar)!);
  const cleared = null as unknown as MountOptions['markSelection'];
  view.rerender(<Chart spec={spec} onSelect={onSelect} markSelection={cleared} />);
  fireEvent.click(view.container.querySelector(bar)!);
  expect(onSelect.mock.calls).toEqual([[mark], [series]]);
});

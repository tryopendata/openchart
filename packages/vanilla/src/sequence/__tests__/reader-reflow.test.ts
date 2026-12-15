/** Keep the reader and crosshair on the same observation as sequence layouts change. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';
import { createAutoHeightContainer, createContainer } from '../../__test-fixtures__/dom';
import { createChart } from '../../mount';
import { createReader } from '../../reader';
import { chartSequence } from '..';

afterEach(() => {
  vi.unstubAllGlobals();
});

function mount(host: HTMLElement, base: ChartSpec, story: unknown) {
  const chart = createChart(host, base, { autoResize: false, sequence: chartSequence(story) });
  onTestFinished(() => {
    chart.destroy();
    host.remove();
  });
  expect(chart.sequence).not.toBeNull();
  const press = (key: string) => host.dispatchEvent(new KeyboardEvent('keydown', { key }));
  return { chart, press };
}

it.each([1, 3])('restores only surviving dates after compact clipping (month %i)', (month) => {
  let width = 640;
  const host = createAutoHeightContainer(() => width);
  const base = rates(true);
  base.data = base.data
    .filter((row) => row.Region === 'North')
    .slice(0, 8)
    .map((row, i) => ({ ...row, Rate: i + 1 }));
  base.overrides = { compact: { encoding: { y: { scale: { domain: [3, 8], clip: true } } } } };
  const { chart, press } = mount(host, base, {
    version: 1,
    intro: { style: 'draw', durationMs: 1000 },
    steps: [],
  });
  for (let i = 0; i < month; i++) press('ArrowRight');
  const reading = () => {
    const tip = host.querySelector<HTMLElement>('[role=tooltip]');
    return tip?.style.display === 'block' ? tip.textContent : null;
  };
  const before = reading();
  expect(before).toBe(month === 1 ? '2024Rate1' : 'Mar 2024Rate3');
  width = 320;
  chart.resize();
  expect(chart.layout.dimensions.width).toBe(320);
  expect(reading()).toBe(month === 1 ? null : before);
});

it('preserves a pinned folded observation through highlight and reset', () => {
  const host = createContainer(640, 420);
  const base = rates();
  const { chart } = mount(host, base, { ...sequence(), start: 'manual' });
  const reader = createReader(host, chart, base, () => {});
  onTestFinished(() => reader.destroy());
  const north = chart.layout.marks.find((m) => m.type === 'line' && m.key === 'North');
  if (north?.type !== 'line' || !north.dataPoints) throw new Error('Missing North line');
  reader.pin(north.dataPoints[3].datum);
  const pinned = reader.selection.pinned;
  expect(pinned).toMatchObject([
    { datum: { Date: '2024-04-01', Region: 'North', Rate: 42 }, state: 'visible' },
  ]);
  chart.setHighlight(['North']);
  expect(reader.selection.pinned).toEqual(pinned);
  chart.setHighlight(null);
  expect(reader.selection.pinned).toEqual(pinned);
});

it('refreshes the slice index when reduced motion cancels a pending filtered intro', () => {
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', () => media);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const host = createContainer(640, 420);
  const base = rates(true);
  const { chart, press } = mount(host, base, {
    version: 1,
    start: 'visible',
    intro: {
      style: 'draw',
      durationMs: 1200,
      spec: { transform: [{ filter: { field: 'Region', equal: 'North' } }] },
    },
    steps: [],
  });
  const reader = createReader(host, chart, base, () => {}, { mode: 'slices' });
  onTestFinished(() => reader.destroy());
  expect(host.querySelector('[data-oc-plot-clip]')?.getAttribute('width')).toBe('0');
  media.matches = true;
  media.dispatchEvent(new Event('change'));
  press('Enter');
  expect(reader.selection.pinned[0]?.members.map((m) => [m.series.label, m.value])).toEqual([
    ['South', 121],
    ['North', 51],
    ['West', 16],
  ]);
});

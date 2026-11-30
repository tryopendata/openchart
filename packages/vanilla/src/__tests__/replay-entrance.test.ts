import {
  applyEditTransaction,
  type ChartSpec,
  type EditTransaction,
  elementRef,
} from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { lineSpec } from '../__test-fixtures__/specs';
import { createFakeObserver, stubPageLayout } from '../__test-fixtures__/visibility';
import { type ChartInstance, createChart, type MountOptions } from '../mount';
import { setObserverFactory } from '../visibility';

const spec: ChartSpec = {
  ...lineSpec,
  animation: true,
  annotations: [{ type: 'text', id: 'peak', x: '2021-01-01', y: 40, text: 'Peak' }],
};

let fake: ReturnType<typeof createFakeObserver>;
let pageLayout: ReturnType<typeof stubPageLayout>;
const charts: ChartInstance[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  fake = createFakeObserver();
  setObserverFactory(fake.factory);
  pageLayout = stubPageLayout();
});

afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  setObserverFactory(null);
  pageLayout.mockRestore();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

function mount(candidate = spec, options?: MountOptions) {
  const container = createContainer();
  const chart = createChart(container, candidate, { autoResize: false, ...options });
  charts.push(chart);
  const svg = () => container.querySelector<SVGElement>('svg.oc-chart')!;
  return { chart, container, svg };
}

describe('replayEntrance', () => {
  it.each([
    'edit',
    'select',
    'read',
  ] as const)('replays in %s mode, keeping selection and the placement tool', (interaction) => {
    const { chart, container, svg } = mount(spec, { interaction, onEdit: vi.fn() });
    fake.fire(container, 1, 400);
    vi.advanceTimersByTime(10_000);
    if (interaction !== 'read') chart.select(elementRef.annotation(0, 'peak'));
    if (interaction === 'edit') chart.setPlacementTool({ type: 'range' });
    const selected = chart.getSelectedElement();
    const tool = chart.getPlacementTool();
    const generation = Number(container.dataset.ocRenderGen);

    chart.replayEntrance();

    expect(container.dataset.ocRenderGen).toBe(String(generation + 1));
    expect(svg().classList.contains('oc-animate')).toBe(true);
    expect(svg().style.getPropertyValue('--oc-play-state')).toBe('paused');
    expect(fake.observedCount()).toBe(1);
    expect(chart.getInteraction()).toBe(interaction);
    expect(chart.getSelectedElement()).toEqual(selected);
    expect(chart.getPlacementTool()).toBe(tool);
    if (selected) expect(container.querySelector('.oc-selection-overlay')).not.toBeNull();
    fake.fire(container, 1, 400);
    vi.advanceTimersByTime(10_000);
    expect(svg().classList.contains('oc-animate')).toBe(false);
    // The override is for replay only: an ordinary update never replays.
    chart.update(spec);
    expect(svg().classList.contains('oc-animate')).toBe(false);
  });

  it.each([
    false,
    { enter: false },
  ] as const)('does not render when the entrance is disabled (%j)', (animation) => {
    const { chart, container, svg } = mount({ ...spec, animation });
    const before = svg();
    const generation = container.dataset.ocRenderGen;
    chart.replayEntrance();
    expect(svg()).toBe(before);
    expect(container.dataset.ocRenderGen).toBe(generation);
    expect(svg().classList.contains('oc-animate')).toBe(false);
    expect(fake.observedCount()).toBe(0);
  });

  it('settles at once under reduced motion, as a first entrance does', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const { chart, container, svg } = mount();
    const entranceState = () => ({
      animate: svg().classList.contains('oc-animate'),
      playState: svg().style.getPropertyValue('--oc-play-state'),
    });
    const first = entranceState();
    // A first entrance keeps oc-animate on the root; CSS turns the animation off.
    expect(first.animate).toBe(true);
    const observed = fake.observedCount();
    chart.replayEntrance();
    expect(entranceState()).toEqual(first);
    expect(fake.observedCount()).toBe(observed);
    const generation = Number(container.dataset.ocRenderGen);
    chart.resize();
    expect(container.dataset.ocRenderGen).toBe(String(generation + 1));
  });

  it('does nothing after destroy', () => {
    const { chart, container } = mount();
    chart.destroy();
    const before = container.innerHTML;
    expect(() => chart.replayEntrance()).not.toThrow();
    expect(container.innerHTML).toBe(before);
    expect(fake.observedCount()).toBe(0);
  });

  it('keeps an edit-mode replay armed across a resize before visibility', () => {
    const { chart, container, svg } = mount(spec, { interaction: 'edit', onEdit: vi.fn() });
    chart.replayEntrance();
    chart.resize();
    expect(svg().classList.contains('oc-animate')).toBe(true);
    expect(svg().style.getPropertyValue('--oc-play-state')).toBe('paused');
    expect(fake.observedCount()).toBe(1);
    fake.fire(container, 1, 400);
    expect(svg().style.getPropertyValue('--oc-play-state')).toBe('');
    vi.advanceTimersByTime(10_000);
    expect(svg().classList.contains('oc-animate')).toBe(false);
    expect(chart.getInteraction()).toBe('edit');
  });

  it('commits a pending keyboard nudge before replay so its update cannot interrupt entrance', () => {
    const onEdit = vi.fn();
    const { chart, container, svg } = mount(spec, { interaction: 'edit', onEdit });
    onEdit.mockImplementation((transaction: EditTransaction) => {
      const result = applyEditTransaction(spec, transaction);
      expect(result.ok).toBe(true);
      if (result.ok) chart.update(result.spec);
    });
    chart.select(elementRef.annotation(0, 'peak'));
    const original = chart.layout.annotations[0];
    svg().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    svg().dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
    expect(onEdit).not.toHaveBeenCalled();
    chart.replayEntrance();
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(chart.layout.annotations[0]).not.toEqual(original);
    const replay = svg();
    fake.fire(container, 1, 400);
    vi.advanceTimersByTime(500);
    expect(svg()).toBe(replay);
    expect(svg().classList.contains('oc-animate')).toBe(true);
    expect(onEdit).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(svg().classList.contains('oc-animate')).toBe(false);
  });

  it('does not render when a flushed nudge destroys the chart', () => {
    const onEdit = vi.fn();
    const { chart, container, svg } = mount(spec, { interaction: 'edit', onEdit });
    onEdit.mockImplementation(() => chart.destroy());
    chart.select(elementRef.annotation(0, 'peak'));
    svg().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    svg().dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
    chart.replayEntrance();
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(container.querySelector('svg.oc-chart')).toBeNull();
    expect(fake.observedCount()).toBe(0);
  });

  it('restarts a playing entrance once, cancelling the previous cleanup and resize', () => {
    const { chart, container, svg } = mount();
    fake.fire(container, 1, 400);
    chart.replayEntrance();
    fake.fire(container, 1, 400);
    const first = svg();
    chart.resize();
    chart.replayEntrance();
    const last = svg();
    expect(last).not.toBe(first);
    expect(first.classList.contains('oc-animate')).toBe(false);
    expect(container.querySelectorAll('.oc-animate')).toHaveLength(1);
    expect(fake.observedCount()).toBe(1);
    fake.fire(container, 1, 400);
    const generation = container.dataset.ocRenderGen;
    vi.advanceTimersByTime(10_000);
    expect(last.classList.contains('oc-animate')).toBe(false);
    expect(svg()).toBe(last);
    expect(container.dataset.ocRenderGen).toBe(generation);
  });

  it('cancels a data-update transition and enters the current data', () => {
    const { chart, container, svg } = mount();
    fake.fire(container, 1, 400);
    vi.advanceTimersByTime(10_000);
    const handle = chart.beginManualUpdate({
      ...spec,
      data: lineSpec.data.map((row) => ({ ...row, value: Number(row.value) * 2 })),
    });
    expect(handle?.running).toBe(true);
    chart.replayEntrance();
    expect(handle?.running).toBe(false);
    expect(chart.sampleLayout()).toBe(chart.layout);
    expect(svg().classList.contains('oc-animate')).toBe(true);
    expect(container.querySelector('.oc-ghost')).toBeNull();
  });

  it('does not render or change the playhead of a playback spec', () => {
    const { chart, container, svg } = mount({
      mark: 'point',
      animation: true,
      data: [
        { year: 2020, key: 'A', x: 1, y: 2 },
        { year: 2021, key: 'A', x: 2, y: 3 },
      ],
      encoding: {
        x: { field: 'x', type: 'quantitative' },
        y: { field: 'y', type: 'quantitative' },
        key: { field: 'key', type: 'nominal' },
        time: { field: 'year', type: 'quantitative' },
      },
    });
    chart.playback!.pause();
    const controller = chart.playback;
    const before = svg();
    const layout = chart.layout;
    const generation = container.dataset.ocRenderGen;
    chart.replayEntrance();
    expect(svg()).toBe(before);
    expect(chart.playback).toBe(controller);
    expect(chart.layout).toBe(layout);
    expect(container.dataset.ocRenderGen).toBe(generation);
  });
});

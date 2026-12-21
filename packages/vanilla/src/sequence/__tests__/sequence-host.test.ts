/** Exercise sequence ownership through the live chart, including rejected reflows. */
import type { ChartInput, ChartSpec, SequenceDiagnostic } from '@opendata-ai/openchart-core';
import { afterEach, expect, it, vi } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';
import {
  createAutoHeightContainer,
  createContainer,
  createMouseEvent,
} from '../../__test-fixtures__/dom';
import { type ChartInstance, createChart, type MountOptions } from '../../mount';
import { chartSequence, type SequenceSnapshot } from '..';

const manual = () => chartSequence({ ...sequence(), start: 'manual' });
const charts: ChartInstance[] = [];
afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mount(
  base: ChartInput = rates(),
  options: MountOptions = {},
  container = createContainer(640, 420),
) {
  const problems: SequenceDiagnostic[] = [];
  const chart = createChart(container, base, {
    sequence: manual(),
    onSequenceDiagnostic: (d) => problems.push(d),
    ...options,
  });
  charts.push(chart);
  let snapshot: SequenceSnapshot | undefined;
  chart.sequence?.subscribe((next) => {
    snapshot = next;
  });
  const lines = () =>
    Array.from(container.querySelectorAll('.oc-mark-line'), (el) => el.getAttribute('data-key'));
  return { chart, container, problems, lines, state: () => snapshot };
}

const zoom = { timeMs: 7500, durationMs: 10900, stepId: 'zoom', playing: true, ended: false };
const idle = { ...zoom, timeMs: 0, stepId: null, playing: false };
const clip = '[data-oc-plot-clip]';

it('warns once for an unbranded companion, then permits attachment to the ordinary chart', () => {
  const warnings: string[] = [];
  const { chart, lines } = mount(rates(), {
    sequence: sequence() as unknown as MountOptions['sequence'],
    onSequenceDiagnostic: undefined,
    onWarn: (message) => warnings.push(message),
  });
  expect([warnings, chart.sequence, lines()]).toEqual([
    [expect.stringMatching(/sequence.*chartSequence/)],
    null,
    ['South', 'North', 'West'],
  ]);
  chart.update(rates(), { sequence: manual() });
  chart.sequence!.goTo('zoom');
  expect(lines()).toEqual(['North']);
});

it('keeps the run on an incompatible base and retires the old commands on a valid edit', () => {
  const base = rates();
  const { chart, container, problems, state } = mount({ ...base, data: { values: base.data } });
  const first = chart.sequence!;
  first.seek(7500);
  first.play();
  const before = container.innerHTML;
  chart.update({ ...rates(), mark: 'point' });
  expect(problems).toEqual([
    expect.objectContaining({ code: 'unsupported-chart', path: 'base.mark' }),
  ]);
  expect([container.innerHTML, state()]).toEqual([before, zoom]);
  chart.update({ ...rates(true), chrome: { title: 'Replacement' } });
  const states: SequenceSnapshot[] = [];
  chart.sequence!.subscribe((s) => states.push(s));
  expect([first.seek(0).ok, states, container.querySelector('.oc-title')?.textContent]).toEqual([
    false,
    [idle],
    'Replacement',
  ]);
  expect(container.querySelector('.oc-animate, .oc-ghost, [data-oc-plot-clip]')).toBeNull();
});

it('disables inspection in motion and restores the visible table and keyboard at settlement', () => {
  const { chart, container } = mount(rates(true));
  const key = () => container.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  const tooltip = () => container.querySelector<HTMLElement>('[role=tooltip]')?.style.display;
  key();
  expect(tooltip()).toBe('block');
  const control = chart.sequence!;
  control.seek(7500);
  key();
  expect(container.querySelector('table, [data-voronoi-overlay]')).toBeNull();
  expect(tooltip()).not.toBe('block');
  expect(container.querySelector(clip)).not.toBeNull();
  control.goTo('zoom');
  key();
  expect(tooltip()).toBe('block');
  expect(
    Array.from(container.querySelectorAll('tbody tr'), (tr) =>
      Array.from(tr.children, (td) => td.textContent),
    ),
  ).toEqual([
    ['2024-03-01', '47', 'North'],
    ['2024-04-01', '42', 'North'],
    ['2024-05-01', '45', 'North'],
    ['2024-06-01', '51', 'North'],
  ]);
  for (const id of ['return', 'intro']) {
    control.goTo(id);
    expect(container.querySelector(clip)).toBeNull();
  }
});

it('preserves the active observation and keyboard position during a settled theme reflow', () => {
  const { chart, container } = mount();
  chart.sequence!.goTo('zoom');
  const next = () => container.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  const reading = () => container.querySelector('[role=tooltip]')?.textContent;
  next();
  next();
  expect(reading()).toContain('42');
  chart.setTheme({ darkMode: 'force' });
  expect(reading()).toContain('42');
  next();
  expect(reading()).toContain('45');
});

it('converges at auto height, keeps the clock through resize and highlight, and ignores an observer echo', () => {
  vi.useFakeTimers();
  let fire: () => void;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        fire = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  let width = 640;
  const base = { ...rates(), chrome: { title: 'Annual rates' } };
  const warnings: string[] = [];
  const { chart, container, state, lines } = mount(
    base,
    { onWarn: (warning) => warnings.push(warning) },
    createAutoHeightContainer(() => width),
  );
  expect(chart.layout.dimensions.height).toBeGreaterThan(400);
  chart.sequence!.seek(7500);
  chart.sequence!.play();
  const previous = container.innerHTML;
  fire!();
  vi.advanceTimersByTime(16);
  expect(container.innerHTML).toBe(previous);
  width = 320;
  chart.resize();
  expect([chart.layout.dimensions.width, state()]).toEqual([320, zoom]);
  chart.setHighlight(['North']);
  expect([chart.layout.dimensions.width, state(), container.querySelector(clip) !== null]).toEqual([
    320,
    zoom,
    true,
  ]);
  expect(container.querySelector('[data-annotation-id="low"]')).not.toBeNull();
  chart.sequence!.showBase();
  expect(lines()).toEqual(['South', 'West', 'North']);
  expect(warnings).toEqual([]);
});

it('pauses at the last valid frame when a breakpoint drops a reference, then recovers with the previous theme', () => {
  let width = 640;
  const base: ChartSpec = {
    ...rates(),
    annotations: [{ type: 'text', id: 'anchor', text: 'Anchor', x: '2024-01-01', y: 51 }],
    overrides: { compact: { annotations: [] } },
  };
  const story = sequence();
  story.steps[0].spec.annotations!.push({ ref: 'anchor', visible: false });
  const { chart, container, state, problems } = mount(
    base,
    { sequence: chartSequence({ ...story, start: 'manual' }) },
    createAutoHeightContainer(() => width),
  );
  chart.sequence!.seek(7500);
  chart.sequence!.play();
  const before = container.innerHTML;
  width = 320;
  chart.setTheme({ darkMode: 'force' });
  expect(problems).toContainEqual(
    expect.objectContaining({
      code: 'unknown-annotation',
      stepId: 'band',
      path: 'steps[0].spec.annotations[1].ref',
    }),
  );
  expect([container.innerHTML, state()]).toEqual([before, { ...zoom, playing: false }]);
  expect(chart.sequence!.play().ok).toBe(false);
  expect(chart.sequence!.goTo('focus').ok).toBe(false);
  expect(container.innerHTML).toBe(before);
  width = 680;
  chart.resize();
  expect([chart.layout.dimensions.width, chart.layout.theme.isDark, state()]).toEqual([
    680,
    false,
    { ...zoom, playing: false },
  ]);
});

it('returns to base in edit, flushes a deferred theme on release and retains selection', () => {
  const base: ChartSpec = {
    ...rates(),
    annotations: [{ id: 'peak', type: 'text', text: 'Peak', x: '2024-06-01', y: 51 }],
  };
  const { chart, container, state, lines } = mount(base, { interaction: 'read', onEdit: () => {} });
  const control = chart.sequence!;
  control.seek(7500);
  control.play();
  chart.setInteraction('edit');
  expect([lines(), state(), control.play().ok]).toEqual([['South', 'North', 'West'], idle, false]);
  chart.select({ type: 'annotation', index: 0 });
  container.querySelector('.oc-annotation-text')!.dispatchEvent(createMouseEvent('mousedown'));
  document.dispatchEvent(createMouseEvent('mousemove', 140, 130));
  chart.setTheme({ darkMode: 'force' });
  chart.resize();
  expect(chart.layout.theme.isDark).toBe(false);
  document.dispatchEvent(createMouseEvent('mouseup', 140, 130));
  expect([chart.layout.theme.isDark, chart.getSelectedElement()]).toEqual([
    true,
    expect.objectContaining({ type: 'annotation', index: 0 }),
  ]);
  chart.setInteraction('read');
  expect([state(), control.play().ok]).toEqual([idle, true]);
});

it('releases ownership even when a subscriber destroys the chart during playback', () => {
  const { chart, container } = mount();
  const control = chart.sequence!;
  control.subscribe((s) => {
    if (s.playing) chart.destroy();
  });
  control.play();
  chart.destroy();
  expect([control.goTo('zoom').ok, chart.sequence, container.innerHTML]).toEqual([false, null, '']);
});

it('reuses the accepted host height after an invalid proposal measured a taller box', () => {
  const { chart, container } = mount();
  chart.sequence!.goTo('zoom');
  container.style.height = '710px';
  chart.update({ ...rates(), mark: 'point' });
  container.style.height = '420px';
  chart.resize();
  expect([chart.layout.dimensions.height, container.querySelector(clip) !== null]).toEqual([
    420,
    true,
  ]);
});

it('permits legend toggles only after the sequence is removed', () => {
  const base: ChartSpec = { ...rates(true), legend: { show: true } };
  const toggles: [string, boolean][] = [];
  const { chart, container, lines } = mount(base, {
    onLegendToggle: (name, visible) => toggles.push([name, visible]),
  });
  const toggle = () =>
    container
      .querySelector('[data-legend-label="South"]')!
      .dispatchEvent(createMouseEvent('click'));
  toggle();
  expect([lines(), toggles]).toEqual([['South', 'North', 'West'], []]);
  chart.update(base, { sequence: null });
  toggle();
  expect([lines(), toggles]).toEqual([['North', 'West'], [['South', false]]]);
});

it('resamples a paused zoom at the new width once the requested face lands', async () => {
  const original = Object.getOwnPropertyDescriptor(document, 'fonts');
  let finish!: () => void;
  const ready = new Promise<void>((resolve) => {
    finish = resolve;
  });
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { check: () => false, ready },
  });
  try {
    const { chart, container, state } = mount(rates(), {
      theme: { fonts: { family: 'PendingFace' } },
    });
    chart.sequence!.seek(7500);
    expect(container.dataset.ocFontsState).toBe('pending');
    container.style.width = '360px';
    finish();
    await ready;
    expect([
      container.dataset.ocFontsState,
      chart.layout.dimensions.width,
      state(),
      container.querySelector(clip) !== null,
    ]).toEqual(['ready', 360, { ...zoom, playing: false }, true]);
  } finally {
    if (original) Object.defineProperty(document, 'fonts', original);
    else Reflect.deleteProperty(document, 'fonts');
  }
});

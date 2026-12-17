/** Reader gestures and controlled selections across real sequence layouts; a moving frame never presents a destination value as a current observation. */
import { prepareSequence } from '@opendata-ai/openchart-engine';
import { afterEach, expect, it, vi } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';
import { value } from '../../../test/sequence-scenes';
import { createContainer } from '../../__test-fixtures__/dom';
import {
  acquireReaderHost,
  type ReaderHostEvent,
  registerReaderHost,
} from '../../interactions/reader-arbitration';
import { createChart } from '../../mount';
import { createObservationReader } from '../../observation-reader';
import { createReader } from '../../reader';
import { renderChartSVG } from '../../svg-renderer';
import { movingLayout } from '../render';

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  vi.useRealTimers();
});

function mount(long = true, keyed = false) {
  const base = rates(long);
  if (keyed) base.encoding.key = { field: 'Date', type: 'temporal' };
  const container = createContainer(640, 420);
  const mounted = createChart(container, { ...base, animation: false }, { autoResize: false });
  const plan = value(prepareSequence(base, sequence(), { width: 640, height: 420 }));
  let layout = mounted.layout;
  let mode: 'moving' | 'settled' = 'settled';
  const chart = {
    ...mounted,
    get layout() {
      return layout;
    },
    sampleLayout: () => layout,
  };
  const listeners = new Set<(event: ReaderHostEvent) => void>();
  const release = registerReaderHost(chart, {
    isEditing: () => false,
    sequenceMode: () => mode,
    getSpec: () => base,
    suspendNavigation() {
      const lease = acquireReaderHost(mounted, {});
      if (!lease) throw new Error('Navigation already owned');
      return lease.release;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
  cleanup.push(() => {
    for (const listener of listeners) listener({ kind: 'destroy' });
    release();
    mounted.destroy();
    container.remove();
  });
  function install(id: string, moving = false) {
    const target = value(plan.resolveStep(id));
    mode = moving ? 'moving' : 'settled';
    layout = moving ? movingLayout(target) : target.layout;
    container.replaceChildren();
    renderChartSVG(layout, container, { plotClip: target.plotClip });
    for (const listener of listeners) listener({ kind: 'layout' });
  }
  const key = (key: string) =>
    container.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  const args = [container, chart, base, () => {}] as const;
  const setMode = (next: typeof mode) => {
    mode = next;
  };
  return { args, container, chart, key, install, setMode };
}

it.each([
  [true, false],
  [false, false],
  [true, true],
  [false, true],
])('keeps only the observed April pin across zoom (long=%s, keyed=%s)', (long, keyed) => {
  const { args, chart, install, key } = mount(long, keyed);
  const reader = createReader(...args);
  const north = chart.layout.marks.find((m) => m.type === 'line' && m.seriesKey === 'North');
  if (north?.type !== 'line') throw new Error('Missing North line');
  const [january, , , april] = north.data;
  reader.pin(january);
  reader.pin(april);
  const before = reader.selection;
  expect(before.pinned.map((p) => p.datum)).toEqual([january, april]);
  install('zoom', true);
  key('ArrowRight');
  key('Enter');
  expect(reader.selection.preview).toBeNull();
  expect(reader.selection.pinned).toEqual(before.pinned);
  install('zoom');
  expect(reader.selection.pinned).toEqual([before.pinned[1]]);
  reader.pin(january);
  reader.pin({ ...april, Region: 'South', Rate: 112 });
  expect(reader.selection.pinned).toEqual([before.pinned[1]]);
  reader.setSelection({ ...before, preview: { ...before.pinned[1], observation: 'missing' } });
  expect(reader.selection.preview).toBeNull();
  expect(reader.selection.pinned).toEqual([before.pinned[1]]);
  key('ArrowRight');
  expect(reader.selection.preview?.datum).toEqual({
    Date: '2024-03-01',
    Region: 'North',
    Rate: 47,
  });
});

it.each([true, false])('rebuilds pinned dates with only visible series (long=%s)', (long) => {
  const { args, container, key, install } = mount(long);
  const reader = createReader(...args, { mode: 'slices' });
  key('Enter');
  for (let i = 0; i < 3; i++) key('ArrowRight');
  key('Enter');
  const before = reader.selection;
  const [january, april] = before.pinned;
  expect(before.pinned.map((p) => p.x.value)).toEqual(['2024-01-01', '2024-04-01']);
  expect(container.querySelector('[data-reader-slice]')).not.toBeNull();
  install('zoom', true);
  key('ArrowRight');
  reader.pin(april);
  expect(reader.selection.pinned).toEqual(before.pinned);
  expect(reader.selection.preview).toBeNull();
  expect(container.querySelector('[data-reader-slice]')).toBeNull();
  install('zoom');
  const visible = { ...april, members: [april.members[1]] };
  expect(reader.selection.pinned).toEqual([visible]);
  reader.pin(january);
  expect(reader.selection.pinned).toEqual([visible]);
  reader.setSelection({ ...before, preview: { ...april, key: 'missing' } });
  expect(reader.selection.preview).toBeNull();
  expect(reader.selection.pinned).toEqual([visible]);
  key('ArrowRight');
  expect(reader.selection.preview?.members.map((m) => [m.series.label, m.value])).toEqual([
    ['North', 47],
  ]);
});

it.each([
  'observations',
  'slices',
])('rejects controlled %s during movement and after destroy', (mode) => {
  const { args, key, install } = mount();
  install('focus');
  function capture<T>(reader: {
    readonly selection: T;
    setSelection(next: T): void;
    clear(): void;
    destroy(): void;
  }) {
    key('ArrowRight');
    key('Enter');
    const before = reader.selection;
    return { reader, before, restore: () => reader.setSelection(before) };
  }
  const { reader, before, restore } =
    mode === 'slices' ? capture(createReader(...args, { mode })) : capture(createReader(...args));
  expect(before.pinned.map((p) => p.state)).toEqual(['visible']);
  reader.clear();
  install('zoom', true);
  const empty = reader.selection;
  restore();
  expect(reader.selection).toEqual(empty);
  install('focus');
  restore();
  expect(reader.selection).toEqual(before);
  reader.clear();
  reader.destroy();
  restore();
  expect(reader.selection.pinned).toEqual([]);
});

it.each(['observations', 'slices'])('cancels queued %s hover and touch across a seek', (mode) => {
  vi.useFakeTimers();
  const { args, container, chart, install } = mount();
  const reader = mode === 'slices' ? createReader(...args, { mode }) : createReader(...args);
  const line = chart.layout.marks.find((m) => m.type === 'line');
  if (!line?.dataPoints) throw new Error('Missing line points');
  const { x: clientX, y: clientY } = line.dataPoints[3];
  const send = (type: string, pointerType = 'touch') =>
    container.dispatchEvent(
      new PointerEvent(type, {
        clientX,
        clientY,
        pointerType,
        pointerId: 1,
        isPrimary: true,
        bubbles: true,
      }),
    );
  send('pointermove', 'mouse');
  vi.advanceTimersToNextFrame();
  expect(reader.selection.preview).not.toBeNull();
  reader.clear();
  send('pointermove', 'mouse');
  send('pointerdown');
  install('zoom', true);
  install('return');
  vi.advanceTimersToNextFrame();
  expect(reader.selection.preview).toBeNull();
  send('pointerup');
  send('click');
  expect(reader.selection.pinned).toEqual([]);
  send('pointerdown');
  send('pointerup');
  send('click');
  expect(reader.selection.pinned.map((p) => p.state)).toEqual(['visible']);
});

it.each([
  'observations',
  'slices',
])('rechecks motion at the %s pointer frame and restores keyboard navigation on teardown', (mode) => {
  vi.useFakeTimers();
  const { args, container, chart, setMode, key } = mount();
  const reader = mode === 'slices' ? createReader(...args, { mode }) : createReader(...args);
  const line = chart.layout.marks.find((m) => m.type === 'line');
  if (!line?.dataPoints) throw new Error('Missing line points');
  const { x: clientX, y: clientY } = line.dataPoints[3];
  container.dispatchEvent(
    new PointerEvent('pointermove', { clientX, clientY, pointerType: 'mouse' }),
  );
  setMode('moving');
  vi.advanceTimersToNextFrame();
  expect(reader.selection.preview).toBeNull();
  key('ArrowRight');
  const crosshair = container.querySelector<SVGElement>('[data-crosshair]');
  expect(crosshair?.style.display).toBe('none');
  reader.destroy();
  setMode('settled');
  key('ArrowRight');
  expect(crosshair?.style.display).toBe('');
});

it.each(['observations', 'slices'])('ignores malformed %s commands on a settled chart', (mode) => {
  const { args, key } = mount();
  const reader = mode === 'slices' ? createReader(...args, { mode }) : createReader(...args);
  key('ArrowRight');
  key('Enter');
  const before = reader.selection;
  reader.pin(null as never);
  reader.setSelection({ pinned: [null] } as never);
  reader.setSelection({ pinned: 'missing' } as never);
  expect(reader.selection).toEqual(before);
});

it('refuses a programmatic pin on a moving frame, then accepts the same visible datum at rest', () => {
  const base = rates(true);
  const container = createContainer();
  const chart = createChart(container, { ...base, animation: false });
  let moving = true;
  const release = registerReaderHost(chart, {
    isEditing: () => false,
    sequenceMode: () => (moving ? 'moving' : 'settled'),
    getSpec: () => base,
    suspendNavigation: () => () => {},
    subscribe: () => () => {},
  });
  const reader = createObservationReader(container, chart, base, () => {});
  const datum = base.data[1];
  reader.pin(datum);
  expect(reader.selection.pinned).toEqual([]);
  moving = false;
  reader.pin(datum);
  expect(reader.selection.pinned).toMatchObject([{ datum, state: 'visible' }]);
  reader.destroy();
  release();
  chart.destroy();
  container.remove();
});

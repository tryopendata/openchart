/** Exercise the live binding through its install contract, with browser events and an explicitly stepped frame clock. */
import type { SequenceDiagnostic } from '@opendata-ai/openchart-core';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';
import { value } from '../../../test/sequence-scenes';
import { createContainer } from '../../__test-fixtures__/dom';
import { createFakeObserver } from '../../__test-fixtures__/visibility';
import { renderChartSVG } from '../../svg-renderer';
import { chartSequence } from '../binding';
import { type SequenceHost, sequenceKey } from '../bridge';
import { movingLayout } from '../render';
import type { SequenceSnapshot } from '../types';

const idle = { timeMs: 0, durationMs: 10900, stepId: null, playing: false, ended: false };
const playing = { ...idle, stepId: 'intro', playing: true };
const zoom = { ...idle, stepId: 'zoom', timeMs: 7150 };
const settled = { ...zoom, timeMs: 8000 };

function refusal(code: string, path: string, message: string, suggestion: string) {
  return { ok: false, diagnostics: [{ code, path, message, suggestion }] };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function loadingFonts() {
  const original = Object.getOwnPropertyDescriptor(document, 'fonts');
  const { promise: ready, resolve, reject } = Promise.withResolvers<void>();
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { ready, status: 'loading' },
  });
  onTestFinished(() => {
    if (original) Object.defineProperty(document, 'fonts', original);
    else Reflect.deleteProperty(document, 'fonts');
  });
  return { ready, resolve, reject };
}

function browser(reduced: boolean) {
  vi.useFakeTimers();
  const observer = createFakeObserver();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback) {
        Object.assign(this, observer.factory(callback, {}));
      }
    },
  );
  const media = Object.assign(new EventTarget(), { matches: reduced });
  vi.stubGlobal('matchMedia', () => media);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  return {
    observer,
    hide(value: boolean) {
      hidden.mockReturnValue(value);
      document.dispatchEvent(new Event('visibilitychange'));
    },
    reduce(value: boolean) {
      media.matches = value;
      media.dispatchEvent(new Event('change'));
    },
  };
}

function attach({ manual = false, reduced = false, animation = true } = {}) {
  const events = browser(reduced);
  const container = createContainer(640, 420);
  const start = manual ? 'manual' : 'visible';
  const binding = chartSequence({ ...sequence(), start })[sequenceKey];
  const stage = (width: number) =>
    value(binding.stage({ ...rates(), animation }, { width, height: 420 }));
  const reports: SequenceDiagnostic[] = [];
  const mode = { editing: false };
  const host: SequenceHost = {
    container,
    canPlay: () => !mode.editing,
    report: (d) => reports.push(d),
    install(target, mode) {
      container.replaceChildren();
      return renderChartSVG(mode === 'moving' ? movingLayout(target) : target.layout, container, {
        plotClip: target.plotClip,
      });
    },
  };
  const session = binding.attach(host, stage(640));
  onTestFinished(() => {
    session.destroy();
    container.remove();
  });
  const history: SequenceSnapshot[] = [];
  session.controller.subscribe((state) => history.push(state));
  return {
    ...events,
    container,
    history,
    reports,
    control: session.controller,
    destroy: () => session.destroy(),
    resize: () => session.rebind(stage(320)),
    see: (ratio = 1) => events.observer.fire(container, ratio),
    mode,
  };
}

it('starts once when fonts, the tab and the viewport are ready, then pauses on exit', async () => {
  const fonts = loadingFonts();
  const { see, hide, history, container, resize, control } = attach();
  see();
  hide(true);
  fonts.resolve();
  await fonts.ready;
  see(0);
  hide(false);
  see(0.1);
  expect(history).toEqual([idle]);
  see(0.25);
  vi.advanceTimersToNextFrame();
  vi.advanceTimersToNextFrame();
  resize();
  expect(container.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 320 420');
  const before = container.innerHTML;
  see(0);
  see();
  vi.advanceTimersToNextFrame();
  const progress = { ...playing, timeMs: 16 };
  expect(history).toEqual([idle, playing, progress, { ...progress, playing: false }]);
  expect(container.innerHTML).toEqual(before);
  control.play();
  expect(history.at(-1)).toEqual(progress);
});

const commands = ['pause', 'showBase', 'seek', 'goTo', 'replay'] as const;
it.each(commands)('%s takes control before the first intersection', (command) => {
  const { control, history, see, resize } = attach();
  if (command === 'seek') control.seek(7150);
  else if (command === 'goTo') control.goTo('zoom');
  else control[command]();
  resize();
  see(0);
  see();
  const expected = {
    pause: [idle],
    showBase: [idle],
    seek: [idle, zoom],
    goTo: [idle, settled],
    replay: [idle, playing, { ...playing, playing: false }],
  };
  expect(history).toEqual(expected[command]);
});

it('keeps a pending start through malformed commands', () => {
  const { control, history, see, reports } = attach();
  control.subscribe(null as never)();
  expect(reports).toEqual([
    {
      code: 'invalid-listener',
      path: 'subscribe',
      message: 'The sequence listener must be a function.',
      suggestion: 'Pass a callback that receives the current sequence state.',
    },
  ]);
  expect(control.seek(Number.NaN)).toEqual(
    refusal(
      'invalid-time',
      'timeMs',
      'Seek time must be finite.',
      'Pass a number of milliseconds.',
    ),
  );
  expect(control.goTo(null as unknown as string)).toEqual(
    refusal(
      'unknown-step',
      'id',
      'No destination has this ID.',
      'Choose intro or a step ID from this sequence.',
    ),
  );
  see();
  expect(history).toEqual([idle, playing]);
});

it('refuses navigation during edits and stays idle on returning to read mode', () => {
  const { control, mode, history, see, container } = attach();
  see();
  mode.editing = true;
  control.showBase();
  const base = container.innerHTML;
  const disabled = refusal(
    'play-disabled',
    'play',
    'The host has disabled playback.',
    'Leave edit mode and try again.',
  );
  expect(control.seek(7150)).toEqual(disabled);
  expect(control.goTo('zoom')).toEqual(disabled);
  expect(control.play()).toEqual(disabled);
  expect(control.replay()).toEqual(disabled);
  mode.editing = false;
  see();
  expect([history, container.innerHTML]).toEqual([[idle, playing, idle], base]);
});

it('settles the current zoom on a preference change and only resumes on request', () => {
  const { control, reduce, container, history, see } = attach({ manual: true });
  see();
  expect(history).toEqual([idle]);
  control.seek(7150);
  control.play();
  const moving = container.innerHTML;
  reduce(true);
  vi.advanceTimersToNextFrame();
  expect(history).toEqual([idle, zoom, { ...zoom, playing: true }, zoom]);
  expect(container.innerHTML).not.toBe(moving);
  expect(container.textContent).toContain('April low');
  reduce(false);
  expect(history.at(-1)).toEqual(zoom);
  control.play();
  expect(history.at(-1)).toEqual({ ...zoom, playing: true });
});

it.each([{ reduced: true }, { animation: false }])('keeps motion off for %j', (options) => {
  const { see, control, history, reduce, container } = attach(options);
  see();
  control.seek(7150);
  const still = container.innerHTML;
  control.goTo('zoom');
  expect(container.innerHTML).toEqual(still);
  reduce(false);
  see();
  expect(history).toEqual([idle, zoom, settled]);
});

it('pauses a detached chart before painting a queued frame', () => {
  const { container, control, history } = attach({ manual: true });
  control.play();
  vi.advanceTimersToNextFrame();
  const before = container.innerHTML;
  container.remove();
  vi.advanceTimersToNextFrame();
  expect([history, container.innerHTML]).toEqual([
    [idle, playing, { ...playing, playing: false }],
    before,
  ]);
});

it('reports a font failure with its cause and keeps manual playback available', async () => {
  const fonts = loadingFonts();
  const { see, reports, control, history } = attach();
  see();
  const cause = new Error('Font unavailable');
  fonts.reject(cause);
  await expect(fonts.ready).rejects.toThrow('Font unavailable');
  expect(reports[0].cause).toEqual(cause);
  expect(JSON.parse(JSON.stringify(reports))).toEqual([
    {
      code: 'fonts-unavailable',
      path: 'start',
      message: 'Font loading failed before the sequence could start.',
      suggestion: 'Check the chart fonts or start playback manually.',
    },
  ]);
  expect(history).toEqual([idle]);
  control.play();
  expect(history).toEqual([idle, playing]);
});

it('releases observers and rejects stale commands even when fonts resolve after disposal', async () => {
  const fonts = loadingFonts();
  const { see, destroy, history, control, observer, reduce, container, reports } = attach();
  see();
  destroy();
  const before = container.innerHTML;
  fonts.resolve();
  await fonts.ready;
  see();
  reduce(true);
  vi.advanceTimersToNextFrame();
  expect([...observer.observed]).toEqual([]);
  expect([history, container.innerHTML, reports]).toEqual([[idle], before, []]);
  const disposed = refusal(
    'disposed',
    'sequence',
    'This player was destroyed.',
    'Use the current player.',
  );
  expect([control.play(), control.exportSVG('zoom')]).toEqual([disposed, disposed]);
});

it.each([
  'tab',
  'viewport',
])('rejects external play while hidden by the %s without disabling navigation', (kind) => {
  const { control, history, see, hide } = attach({ manual: true });
  see();
  control.play();
  if (kind === 'tab') hide(true);
  else see(0);
  expect(control.goTo('zoom').ok).toBe(true);
  expect(control.play().ok).toBe(false);
  expect(control.replay().ok).toBe(false);
  vi.advanceTimersToNextFrame();
  hide(false);
  see();
  vi.advanceTimersToNextFrame();
  expect(history).toEqual([idle, playing, { ...playing, playing: false }, settled]);
  expect(control.play().ok).toBe(true);
  expect(history.at(-1)).toEqual({ ...settled, playing: true });
});

it('holds the actual draw opening through a pending resize without flashing the completed lines', () => {
  const { container, see, resize, history } = attach();
  const edge = () => container.querySelector('[data-oc-plot-clip]')?.getAttribute('width');
  expect(edge()).toBe('0');
  resize();
  expect(edge()).toBe('0');
  see();
  expect([edge(), history]).toEqual(['0', [idle, playing]]);
  vi.advanceTimersToNextFrame();
  vi.advanceTimersToNextFrame();
  expect(Number(edge())).toBeGreaterThan(0);
});

it.each([
  'pause',
  'reduce',
  'fonts',
])('restores the complete base when %s cancels the waiting draw', async (reason) => {
  const fonts = loadingFonts();
  const { container, see, control, reduce, history } = attach();
  const edge = () => Number(container.querySelector('[data-oc-plot-clip]')?.getAttribute('width'));
  see();
  expect(edge()).toBe(0);
  if (reason === 'pause') control.pause();
  else if (reason === 'reduce') reduce(true);
  else fonts.reject(new Error('font load'));
  if (reason !== 'fonts') fonts.resolve();
  await Promise.allSettled([fonts.ready]);
  see();
  expect(edge()).toBeGreaterThan(100);
  expect(history).toEqual([idle]);
});

it('cancels an in-progress interval on tab hide and waits for explicit Play', () => {
  const container = createContainer(640, 420);
  const binding = chartSequence({ ...sequence(), start: 'manual' })[sequenceKey];
  const plan = value(binding.stage(rates(), { width: 640, height: 420 }));
  const session = binding.attach(
    {
      container,
      canPlay: () => true,
      report: (problem) => {
        throw new Error(problem.message);
      },
      install(target, mode) {
        container.replaceChildren();
        return renderChartSVG(mode === 'moving' ? movingLayout(target) : target.layout, container, {
          plotClip: target.plotClip,
        });
      },
    },
    plan,
  );
  const player = session.controller;
  let playing = false;
  const stop = player.subscribe((state) => {
    playing = state.playing;
  });
  try {
    player.seek(7150);
    player.play();
    expect(playing).toBe(true);
    const before = container.innerHTML;
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(playing).toBe(false);
    vi.restoreAllMocks();
    document.dispatchEvent(new Event('visibilitychange'));
    expect([playing, container.innerHTML]).toEqual([false, before]);
  } finally {
    vi.restoreAllMocks();
    stop();
    session.destroy();
    container.remove();
  }
});

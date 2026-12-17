/** Drive the public controls with deterministic browser timestamps and an observable SVG host. */
import type { SequenceDiagnostic } from '@opendata-ai/openchart-core';
import { type PreparedSequence, prepareSequence } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';
import { example, value } from '../../../test/sequence-scenes';
import { createSequenceFrames } from '../frames';
import { createSequencePlayer } from '../player';
import type { PlayerOptions, SequenceSnapshot } from '../types';

function refusal(code: string, path: string, message: string, suggestion: string, stepId?: string) {
  const issue: SequenceDiagnostic = { code, path, message, suggestion };
  if (stepId !== undefined) issue.stepId = stepId;
  return { ok: false, diagnostics: [issue] };
}

function screen(plan: PreparedSequence) {
  const host = document.createElement('div');
  const history: string[] = [];
  function scene(id: string | null) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.textContent = id ?? 'base';
    return svg;
  }
  function painter(svg: SVGElement, start: string) {
    return {
      paint(progress: number) {
        svg.textContent = `${start} ${progress}`;
      },
      dispose() {
        svg.textContent = '';
      },
    };
  }
  const frames = createSequenceFrames(plan, {
    install(target, mode) {
      const svg = scene(target.id);
      history.push(`${mode} ${svg.textContent}`);
      host.replaceChildren(svg);
      return svg;
    },
    source: (target) => scene(target.id),
    intro: (svg, target, style) => painter(svg, `${style} ${target.id}`),
    segment({ source, svg, to }, interval) {
      return painter(svg, `${source.textContent} to ${to.id} at ${interval.atMs}`);
    },
  });
  return { frames, host, history };
}

function setup(plan = example(), options: PlayerOptions = {}) {
  const view = screen(plan);
  const queue = new Map<number, FrameRequestCallback>();
  let next = 0;
  function take() {
    const callbacks = [...queue.values()];
    queue.clear();
    return (now: number) => {
      for (const callback of callbacks) callback(now);
    };
  }
  const player = createSequencePlayer(plan, view.frames, {
    ...options,
    scheduler: {
      request(callback) {
        queue.set(next, callback);
        return next++;
      },
      cancel: (id) => queue.delete(id),
    },
  });
  return { ...view, player, take, tick: (now: number) => take()(now) };
}

it('matches direct and reversed seeks after skipping to the end of playback', () => {
  const { player, host, tick, history } = setup();
  player.play();
  expect(host.textContent).toBe('draw intro 0');
  tick(2000);
  tick(9500);
  expect(host.textContent).toBe('focus to zoom at 7000 0.8778');
  tick(14000);
  expect([host.textContent, player.getState()]).toEqual([
    'return',
    { timeMs: 10900, durationMs: 10900, stepId: 'return', playing: false, ended: true },
  ]);
  player.seek(7500);
  expect(host.textContent).toBe('focus to zoom at 7000 0.8778');
  player.seek(7000);
  expect(host.textContent).toBe('focus to zoom at 7000 0');
  player.seek(8000);
  player.seek(9999);
  expect(host.textContent).toBe('zoom');
  player.seek(7500);
  expect(host.textContent).toBe('focus to zoom at 7000 0.8778');
  expect(history.join(', ')).toBe(
    'settled base, moving intro, moving zoom, settled return, moving zoom, settled zoom, moving zoom',
  );
});

it('anchors resume on the first new frame even when an old callback arrives late', () => {
  const { player, tick, take, host } = setup();
  player.play();
  tick(0);
  const beforeIntroEnd = 1199.9999999999998;
  tick(beforeIntroEnd);
  const late = take();
  player.pause();
  player.pause();
  player.play();
  late(1900);
  tick(10000);
  expect(player.getState()).toEqual({
    stepId: 'intro',
    timeMs: beforeIntroEnd,
    durationMs: 10900,
    playing: true,
    ended: false,
  });
  tick(12000);
  expect([host.textContent, player.getState()]).toEqual([
    'intro to band at 3000 0.8778',
    { stepId: 'band', timeMs: 3200, durationMs: 10900, playing: true, ended: false },
  ]);
  player.replay();
  expect([host.textContent, player.getState()]).toEqual([
    'draw intro 0',
    { stepId: 'intro', timeMs: 0, durationMs: 10900, playing: true, ended: false },
  ]);
});

it('restores the pinned destination across a rebind before resuming at a shared cut', () => {
  const spec = sequence();
  spec.steps[0].atMs = 1200;
  spec.steps[0].durationMs = 0;
  const prepare = (width: number) => value(prepareSequence(rates(), spec, { width, height: 420 }));
  const { player, tick } = setup(prepare(640));
  player.goTo('intro');
  const compact = prepare(320);
  const resized = screen(compact);
  player.rebind(compact, resized.frames);
  expect([resized.host.textContent, player.getState()]).toEqual([
    'intro',
    { stepId: 'intro', timeMs: 1200, durationMs: 10900, playing: false, ended: false },
  ]);
  player.play();
  expect(resized.host.textContent).toBe('band');
  tick(9000);
  tick(13200);
  const wide = prepare(640);
  const restored = screen(wide);
  player.rebind(wide, restored.frames);
  expect([resized.host.textContent, restored.host.textContent, player.getState()]).toEqual([
    '',
    'band to focus at 5000 0.8778',
    { stepId: 'focus', timeMs: 5400, durationMs: 10900, playing: true, ended: false },
  ]);
  tick(13600);
  expect(restored.host.textContent).toBe('focus');
});

it('settles in place when motion stops and navigates without interpolating', () => {
  const { player, host, tick } = setup();
  player.play();
  tick(500);
  tick(5900);
  expect(host.textContent).toBe('band to focus at 5000 0.8778');
  player.setMotion(false);
  tick(12000);
  expect([host.textContent, player.getState()]).toEqual([
    'focus',
    { stepId: 'focus', timeMs: 5400, durationMs: 10900, playing: false, ended: false },
  ]);
  expect(player.play()).toEqual(
    refusal('motion-disabled', 'play', 'Motion is disabled.', 'Use seek or goTo to navigate.'),
  );
  player.seek(7000);
  expect(host.textContent).toBe('zoom');
  player.replay();
  expect([host.textContent, player.getState()]).toEqual([
    'intro',
    { stepId: 'intro', timeMs: 0, durationMs: 10900, playing: false, ended: false },
  ]);
});

it('never publishes obsolete states after a listener navigates, unsubscribes or destroys', () => {
  const { player, tick, host } = setup();
  const events: SequenceSnapshot[] = [];
  let unsubscribe: () => void;
  player.subscribe((state) => {
    if (state.playing && state.timeMs === 600) player.seek(5400);
    if (state.playing && state.timeMs === 5400) unsubscribe();
    if (state.timeMs === 5500) player.destroy();
  });
  unsubscribe = player.subscribe((state) => events.push(state));
  player.play();
  tick(500);
  tick(1100);
  player.play();
  tick(2000);
  tick(2100);
  tick(16000);
  player.destroy();
  expect([host.textContent, events]).toEqual([
    '',
    [
      { stepId: null, timeMs: 0, durationMs: 10900, playing: false, ended: false },
      { stepId: 'intro', timeMs: 0, durationMs: 10900, playing: true, ended: false },
      { stepId: 'focus', timeMs: 5400, durationMs: 10900, playing: false, ended: false },
    ],
  ]);
  expect(player.seek(0)).toEqual(
    refusal('disposed', 'sequence', 'This player was destroyed.', 'Use the current player.'),
  );
});

it('keeps equivalent targets settled through the authored interval', () => {
  const spec = sequence();
  spec.steps[1].spec = spec.steps[0].spec;
  const { player, host, history } = setup(value(prepareSequence(rates(), spec)));
  player.seek(5000);
  player.seek(5400);
  player.seek(5900);
  expect([host.textContent, history]).toEqual(['focus', ['settled base', 'settled focus']]);
});

it('refuses invalid commands and edit-mode playback without replacing a paused view', () => {
  const { player, host } = setup(example(), { canPlay: () => false });
  player.seek(600);
  const blocked = refusal(
    'play-disabled',
    'play',
    'The host has disabled playback.',
    'Leave edit mode and try again.',
  );
  expect([player.play(), player.replay()]).toEqual([blocked, blocked]);
  const invalid = refusal(
    'invalid-time',
    'timeMs',
    'Seek time must be finite.',
    'Pass a number of milliseconds.',
  );
  expect(player.seek('0' as unknown as number)).toEqual(invalid);
  expect(player.goTo('')).toEqual(
    refusal(
      'unknown-step',
      'id',
      'No destination has this ID.',
      'Choose intro or a step ID from this sequence.',
      '',
    ),
  );
  expect([host.textContent, player.getState()]).toEqual([
    'draw intro 0.8778',
    { stepId: 'intro', timeMs: 600, durationMs: 10900, playing: false, ended: false },
  ]);
});

it('distinguishes idle, intro, a paused seek, a settled destination and the last hold', () => {
  let view = '';
  const player = createSequencePlayer(example(), {
    still(target) {
      view = target.id ?? 'base';
    },
    sample(frame) {
      view = `${frame.phase}/${frame.stepId}`;
    },
    dispose() {},
  });
  let state: SequenceSnapshot | undefined;
  const stop = player.subscribe((s) => {
    state = s;
  });
  const check = (picture: string, timeMs: number, stepId: string | null, ended = false) => {
    expect([view, state]).toEqual([
      picture,
      { stepId, timeMs, durationMs: 10900, playing: false, ended },
    ]);
  };
  player.pause();
  check('base', 0, null);
  player.seek(0);
  check('intro/intro', 0, 'intro');
  player.goTo('intro');
  check('intro', 1200, 'intro');
  player.seek(99999);
  check('return', 10900, 'return', true);
  player.seek(7500);
  check('transition/zoom', 7500, 'zoom');
  expect(player.seek(Number.NaN).ok).toBe(false);
  expect(player.goTo('unknown').ok).toBe(false);
  check('transition/zoom', 7500, 'zoom');
  player.showBase();
  check('base', 0, null);
  stop();
  player.destroy();
});

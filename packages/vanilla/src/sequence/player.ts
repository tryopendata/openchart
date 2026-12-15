/** Own the absolute playhead, its single animation frame and committed state notifications. */
import { type SequenceResult, sequenceAt } from '@opendata-ai/openchart-core';
import type { PreparedSequence } from '@opendata-ai/openchart-engine';
import type { PlaybackFrameScheduler } from '../playback/clock';
import { scheduledTarget } from './frames';
import type { FrameSink, PlayerOptions, SequencePlayer, SequenceSnapshot } from './types';

const browserFrames: PlaybackFrameScheduler = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (id) => cancelAnimationFrame(id),
};

type Command = SequenceResult<void>;
type Listener = (state: SequenceSnapshot) => void;

function success(): Command {
  return { ok: true, value: undefined, warnings: [] };
}

function refused(code: string, path: string, message: string, suggestion: string) {
  return { ok: false as const, diagnostics: [{ code, path, message, suggestion }] };
}

/** Reject calls through a controller retained after replacement or teardown. */
export function disposed() {
  return refused('disposed', 'sequence', 'This player was destroyed.', 'Use the current player.');
}

/** Navigation and playback must both respect the chart's interaction mode. */
export function playbackDisabled() {
  return refused(
    'play-disabled',
    'play',
    'The host has disabled playback.',
    'Leave edit mode and try again.',
  );
}

class Player implements SequencePlayer {
  private state: SequenceSnapshot;
  private listeners = new Set<Listener>();
  private scheduler: PlaybackFrameScheduler;
  private pending?: number;
  private generation = 0;
  private anchor?: { now: number; timeMs: number };
  private motionEnabled = true;
  private destroyed = false;
  // An explicit destination can share its end time with the next cut.
  private pinned = false;

  constructor(
    private plan: PreparedSequence,
    private frames: FrameSink,
    private options: PlayerOptions,
  ) {
    this.scheduler = options.scheduler ?? browserFrames;
    this.state = {
      timeMs: 0,
      durationMs: plan.durationMs,
      stepId: null,
      playing: false,
      ended: false,
    };
    this.refresh();
  }

  private get motion() {
    return this.plan.motion && this.options.motion !== false && this.motionEnabled;
  }

  private stop() {
    this.generation++;
    if (this.pending !== undefined) this.scheduler.cancel(this.pending);
    this.pending = undefined;
    this.anchor = undefined;
  }

  private request() {
    const generation = this.generation;
    this.pending = this.scheduler.request((now) => {
      if (generation !== this.generation) return;
      this.pending = undefined;
      if (this.options.canPlay && !this.options.canPlay()) {
        this.pause();
        return;
      }
      // Subtract the timestamps first so the anchor frame cannot round up into a cut.
      this.anchor ??= { now, timeMs: this.state.timeMs };
      const timeMs = this.anchor.timeMs + (now - this.anchor.now);
      if (timeMs > this.state.timeMs) this.sample(timeMs, true);
      else this.request();
    });
  }

  private commit(timeMs: number, stepId: string | null, playing: boolean, pinned = false): Command {
    if (this.destroyed) return disposed();
    const { durationMs, schedule } = this.plan;
    const ended = timeMs === durationMs && stepId === schedule.intervals.at(-1)!.id;
    const next = { timeMs, stepId, durationMs, playing: playing && !ended, ended };
    if (!next.playing) this.stop();
    else if (this.pending === undefined) this.request();
    this.pinned = pinned;
    const previous = this.state;
    if (
      previous.timeMs === timeMs &&
      previous.stepId === stepId &&
      previous.playing === next.playing &&
      previous.durationMs === durationMs &&
      previous.ended === ended
    ) {
      this.options.painted?.();
      return success();
    }
    this.state = next;
    this.options.painted?.();
    for (const listener of [...this.listeners]) {
      // A listener can synchronously replace this state or destroy the player.
      if (this.state !== next || this.destroyed) break;
      if (this.listeners.has(listener)) listener({ ...next });
    }
    return success();
  }

  private sample(ms: number, playing: boolean): Command {
    const previous = this.state;
    const frame = sequenceAt(this.plan.schedule, ms);
    if (this.motion && frame.phase !== 'hold') this.frames.sample(frame);
    else this.frames.still(scheduledTarget(this.plan, frame.stepId));
    if (this.state !== previous) return success();
    return this.commit(frame.timeMs, frame.stepId, playing && this.motion);
  }

  private start(replay: boolean): Command {
    if (this.destroyed) return disposed();
    if (this.options.canPlay && !this.options.canPlay()) return playbackDisabled();
    if (!this.motion && !replay)
      return refused(
        'motion-disabled',
        'play',
        'Motion is disabled.',
        'Use seek or goTo to navigate.',
      );
    if (!replay && (this.state.playing || this.state.ended)) return success();
    this.stop();
    return this.sample(replay ? 0 : this.state.timeMs, true);
  }

  play = () => this.start(false);
  replay = () => this.start(true);
  getState = () => ({ ...this.state });

  pause = (): Command => {
    if (this.destroyed) return disposed();
    if (!this.state.playing) return success();
    return this.commit(this.state.timeMs, this.state.stepId, false);
  };

  seek = (ms: number): Command => {
    if (this.destroyed) return disposed();
    if (!Number.isFinite(ms))
      return refused(
        'invalid-time',
        'timeMs',
        'Seek time must be finite.',
        'Pass a number of milliseconds.',
      );
    return this.sample(ms, false);
  };

  goTo = (id: string): Command => {
    if (this.destroyed) return disposed();
    const target = this.plan.resolveStep(id);
    if (!target.ok) return target;
    const interval = this.plan.schedule.intervals.find((step) => step.id === id)!;
    this.frames.still(target.value);
    return this.commit(interval.endMs, id, false, true);
  };

  showBase = (): Command => {
    if (this.destroyed) return disposed();
    this.frames.still(this.plan.base);
    return this.commit(0, null, false);
  };

  subscribe = (listener: Listener) => {
    if (this.destroyed) return () => {};
    const subscription: Listener = (state) => listener(state);
    this.listeners.add(subscription);
    try {
      subscription(this.getState());
    } catch (error) {
      this.listeners.delete(subscription);
      throw error;
    }
    return () => this.listeners.delete(subscription);
  };

  private refresh() {
    const { stepId, timeMs, playing } = this.state;
    if (stepId === null) {
      // Keep the opening pose on screen while waiting, without starting the clock.
      if (this.motion && this.options.waitingForStart?.() && this.plan.introStyle !== 'none')
        this.frames.sample(sequenceAt(this.plan.schedule, 0));
      else this.frames.still(this.plan.base);
    } else if (this.pinned) this.frames.still(scheduledTarget(this.plan, stepId));
    else this.sample(timeMs, playing);
  }

  private suspended = false;

  suspend() {
    this.suspended = true;
    this.pause();
  }

  setMotion(enabled: boolean) {
    if (this.destroyed) return;
    const previous = this.motion;
    this.motionEnabled = enabled;
    if (!this.suspended && this.motion !== previous) {
      this.refresh();
      this.options.painted?.();
    }
  }

  rebind(plan: PreparedSequence, frames: FrameSink) {
    if (this.destroyed) return;
    this.frames.dispose();
    this.frames = frames;
    this.suspended = false;
    this.plan = plan;
    this.refresh();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stop();
    this.state = { ...this.state, playing: false };
    this.listeners.clear();
    this.frames.dispose();
  }
}

/**
 * Install the idle base and expose controls for a prepared sequence.
 * @throws If the host cannot install the base view.
 */
export function createSequencePlayer(
  plan: PreparedSequence,
  frames: FrameSink,
  options: PlayerOptions = {},
): SequencePlayer {
  return new Player(plan, frames, options);
}

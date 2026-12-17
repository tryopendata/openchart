/** Connect a prepared companion to one live chart. */
import type { SequenceResult, SequenceSpec } from '@opendata-ai/openchart-core';
import { type PreparedSequence, validateSequence } from '@opendata-ai/openchart-engine';
import {
  type ChartSequenceController,
  type SequenceBinding,
  type SequenceHost,
  type SequenceSession,
  sequenceKey,
} from './bridge';
import { exportTargetSVG } from './export';
import { createSequencePlayer, disposed, playbackDisabled } from './player';
import { companionIssues, paintDiagnostics, prepareSequenceScene } from './preflight';
import { sequenceFrames } from './render';
import type { SequencePlayer } from './types';
import { SequenceVisibility } from './visibility';

// A plain object can acquire a fresh proxy when a Svelte host replaces deep
// state. Keep the binding opaque so a restyle preserves the same controller.
class Binding implements SequenceBinding {
  declare readonly [sequenceKey]: SequenceBinding[typeof sequenceKey];
  private readonly json?: string;

  constructor(input: unknown) {
    // A host can keep editing its draft after this binding is accepted. Validate
    // before serialization so invalid JSON values cannot silently disappear.
    let annotations: SequenceSpec['annotations'];
    let stage: SequenceBinding[typeof sequenceKey]['stage'];
    try {
      const validated = validateSequence(input);
      if (validated.ok) {
        this.json = JSON.stringify(validated.value);
        const snapshot: SequenceSpec = JSON.parse(this.json);
        annotations = snapshot.annotations;
        stage = (base, options, notes) =>
          prepareSequenceScene(
            base,
            notes ? { ...snapshot, annotations: notes } : snapshot,
            options,
          );
      } else {
        // A parent can recreate the same invalid companion when it shows
        // the diagnostics. Compare the reported faults without serializing
        // untrusted input or confusing an invalid binding with a valid one.
        this.json = `invalid:${JSON.stringify(validated.diagnostics)}`;
        stage = () => validated;
      }
    } catch (cause) {
      const problem = {
        code: 'invalid-sequence',
        path: 'sequence',
        message: 'The companion could not be read as JSON.',
        suggestion: 'Pass a portable sequence object.',
      };
      Object.defineProperty(problem, 'cause', { value: cause });
      stage = () => ({ ok: false, diagnostics: [problem] });
    }
    this[sequenceKey] = { stage, annotations, attach: (host, plan) => new Session(host, plan) };
  }

  matches(other: unknown) {
    return other instanceof Binding && this.json !== undefined && this.json === other.json;
  }
}

/** Snapshot portable JSON for a chart. Create a new binding to apply edits. */
export function chartSequence(input: unknown): SequenceBinding {
  return new Binding(input);
}

class Session implements SequenceSession {
  private player: SequencePlayer;
  private visibility: SequenceVisibility;
  private destroyed = false;
  private installed = false;
  blocked = false;

  // Edits always target the accepted base, even while playback is suspended.
  resetForEdit() {
    this.manual(this.player.showBase());
  }

  suspend(cause?: unknown) {
    this.blocked = true;
    this.visibility.cancelStart();
    this.player.suspend();
    if (cause !== undefined) {
      const problem = {
        code: 'invalid-reflow',
        path: 'options',
        message: 'Cannot resize or restyle this chart.',
        suggestion: 'Check the chart size and theme.',
      };
      Object.defineProperty(problem, 'cause', { value: cause });
      this.host.report(problem);
    }
  }

  private unavailable(): SequenceResult<void> {
    return {
      ok: false,
      diagnostics: [
        {
          code: 'play-disabled',
          path: 'sequence',
          message: 'The sequence does not fit this chart.',
          suggestion: 'Resolve the last reflow diagnostic or replace the sequence.',
        },
      ],
    };
  }

  private frames(plan: PreparedSequence) {
    return sequenceFrames(plan, (target, mode) => {
      this.installed = true;
      return this.host.install(target, mode);
    });
  }
  private painted = () => {
    if (!this.installed) return;
    this.installed = false;
    this.host.layout?.();
  };

  constructor(
    private host: SequenceHost,
    private plan: PreparedSequence,
  ) {
    const pending = plan.schedule.start === 'visible' && plan.motion && host.canPlay();
    this.player = createSequencePlayer(plan, this.frames(plan), {
      waitingForStart: () => this.visibility?.pendingStart ?? pending,
      painted: this.painted,
      canPlay: () => this.canPlay() && !this.visibility?.hidden,
    });
    this.installed = false;
    this.visibility = new SequenceVisibility(host, this.player, pending);
  }

  private canPlay = () => this.host.canPlay() && this.host.container.isConnected;

  private manual(command: SequenceResult<void>) {
    if (command.ok) this.visibility.cancelStart();
    return command;
  }

  private start(replay: boolean): SequenceResult<void> {
    if (this.destroyed) return disposed();
    if (this.blocked) return this.unavailable();
    if (this.visibility.hidden)
      return {
        ok: false,
        diagnostics: [
          {
            code: 'play-disabled',
            path: replay ? 'replay' : 'play',
            message: 'The chart is hidden.',
            suggestion: 'Bring the chart into view before playing.',
          },
        ],
      };
    return this.manual(replay ? this.player.replay() : this.player.play());
  }

  private navigate(command: () => SequenceResult<void>) {
    if (this.destroyed) return disposed();
    if (this.blocked) return this.unavailable();
    if (!this.canPlay()) return playbackDisabled();
    return this.manual(command());
  }

  readonly controller: ChartSequenceController = {
    play: () => this.start(false),
    pause: () =>
      this.manual(this.visibility.pendingStart ? this.player.showBase() : this.player.pause()),
    replay: () => this.start(true),
    seek: (ms) => this.navigate(() => this.player.seek(ms)),
    goTo: (id) => this.navigate(() => this.player.goTo(id)),
    showBase: () => (this.blocked ? this.unavailable() : this.manual(this.player.showBase())),
    subscribe: (listener) => {
      if (this.destroyed) return () => {};
      if (typeof listener === 'function') return this.player.subscribe(listener);
      this.host.report({
        code: 'invalid-listener',
        path: 'subscribe',
        message: 'The sequence listener must be a function.',
        suggestion: 'Pass a callback that receives the current sequence state.',
      });
      return () => {};
    },
    exportSVG: (id) => {
      if (this.destroyed) return disposed();
      const target = this.plan.resolveStep(id);
      if (!target.ok) return target;
      const issues = this.host.paintIssues?.();
      const diagnostics =
        issues && paintDiagnostics([...issues.base, ...companionIssues(issues.annotations)], id);
      if (diagnostics?.length) return { ok: false, diagnostics };
      return exportTargetSVG(this.host.container, this.plan, target.value);
    },
  };

  destroy = () => {
    if (this.destroyed) return;
    this.destroyed = true;
    this.blocked = false;
    this.visibility.destroy();
    this.player.destroy();
  };

  rebind(plan: PreparedSequence) {
    if (this.destroyed) return;
    this.blocked = false;
    this.plan = plan;
    if (!plan.motion) this.visibility.cancelStart();
    this.player.rebind(plan, this.frames(plan));
    this.painted();
    this.visibility.check();
  }
}

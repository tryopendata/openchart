/**
 * The appearance a geo map or race mount has committed, with the publisher subscription and
 * the diagnostics of the action in progress. Every action (create, update, setTheme,
 * refreshTheme, an automatic publisher change, a resize or a font load) compiles against one
 * candidate. Its warnings and the candidate's new host issues reach the caller only once the
 * action commits, so a rejected update reports nothing and leaves nothing behind.
 */

import type { CompileOptions, CompileWarning, ThemeConfig } from '@opendata-ai/openchart-core';
import {
  type Appearance,
  type AppearanceOptions,
  readAppearance,
  redrawsAppearance,
  watchAppearance,
} from './theme/appearance';
import type { HostSubscription } from './theme/contract';
import { newHostIssues, reportHostIssues } from './theme/publisher';

/** The caller's warning sinks, as mount options carry them. */
export type DiagnosticSinks = Pick<CompileOptions, 'onWarn' | 'onDiagnostic'>;

/** Sinks handed to one action's compile. They hold everything until the action commits. */
export interface BufferedSinks extends DiagnosticSinks {
  /** For `prepareRace`, which reports structured warnings. */
  onPrepareWarn?: (warning: CompileWarning) => void;
}

export interface MountAppearance<S> {
  /** The candidate behind the view on screen. Its `source` and `options` are the raw inputs. */
  readonly committed: Appearance<S>;
  /**
   * Read the publisher once for an action. `options` replaces the committed options when
   * given; nothing is committed.
   */
  prepare(source: S, options?: AppearanceOptions): Appearance<S>;
  /**
   * Run one action's compile with buffered sinks. Only `report` delivers, so a compile that
   * throws reports nothing.
   */
  attempt<T>(compile: (sinks: BufferedSinks) => T): T;
  /** Accept the candidate an action compiled. Nothing is delivered yet. */
  commit(next: Appearance<S>): void;
  /**
   * Deliver the committed action's buffered warnings, then each host issue no earlier
   * candidate reported, with the committed viewport. Call once the view is drawn: a callback
   * may destroy the mount.
   */
  report(viewport: { width: number; height: number }, authoredUpdate?: boolean): void;
  /** Start delivering publisher changes the mount has not committed. Call once, after mount. */
  watch(accept: (next: Appearance<S>) => void): void;
  /** Track the host's current ancestors and mode after an explicit action. */
  rebind(): void;
  /** Release the subscription and drop pending warnings. Safe to call repeatedly. */
  dispose(): void;
}

/** The structured warning code prepare and layout both report; layout owns it. */
const THEME_ISSUE_CODE = 'theme.invalid-override';

/**
 * Sample the host for the mount's first render. The host must already carry its stable root
 * classes so the sample reads the cascade the view paints in.
 */
export function createMountAppearance<S extends { theme?: ThemeConfig }>(
  host: HTMLElement,
  source: S,
  options: AppearanceOptions,
  sinks: DiagnosticSinks,
): MountAppearance<S> {
  const read = (value: S, next: AppearanceOptions, previous?: Appearance<S>) =>
    readAppearance(host, value, next, previous);

  let committed = read(source, options);
  let reported: Appearance<S> | undefined;
  let subscription: HostSubscription | undefined;
  let pending: (() => void)[] = [];
  let live = true;

  // Stable functions, so the engine's per-sink deprecation memory spans the mount.
  const onWarn = sinks.onWarn;
  const onDiagnostic = sinks.onDiagnostic;
  const buffered: BufferedSinks = {
    onWarn:
      typeof onWarn === 'function'
        ? (message) => {
            pending.push(() => onWarn(message));
          }
        : undefined,
    onDiagnostic:
      typeof onDiagnostic === 'function'
        ? (diagnostic) => {
            pending.push(() => onDiagnostic(diagnostic));
          }
        : undefined,
    // Preparation has no viewport. Its theme issues come again from layout, with one.
    onPrepareWarn:
      typeof onWarn === 'function'
        ? (warning) => {
            if (warning.code !== THEME_ISSUE_CODE) pending.push(() => onWarn(warning.message));
          }
        : undefined,
  };

  return {
    get committed() {
      return committed;
    },
    prepare(value, next = committed.options) {
      return read(value, next, committed);
    },
    attempt(compile) {
      // A rejected action's warnings stay here until the next action starts and drops them.
      pending = [];
      return compile(buffered);
    },
    commit(next) {
      committed = next;
    },
    report(viewport, authoredUpdate = false) {
      const deliver = !authoredUpdate && redrawsAppearance(committed, reported) ? [] : pending;
      pending = [];
      for (const send of deliver) {
        if (!live) return;
        send();
      }
      if (!live || reported === committed) return;
      const issues = newHostIssues(committed, reported);
      reported = committed;
      if (!issues.length) return;
      // Callers pass a layout; the diagnostic carries only its size.
      const { width, height } = viewport;
      reportHostIssues({ ...committed, issues }, { width, height }, sinks);
    },
    watch(accept) {
      subscription ??= watchAppearance(host, () => committed, accept);
    },
    rebind() {
      subscription?.rebind();
    },
    dispose() {
      live = false;
      subscription?.dispose();
      subscription = undefined;
      pending = [];
    },
  };
}

/**
 * The appearance one Sankey, bar list or tile map mount has committed, and the transaction
 * that replaces it. Every action (create, update, resize, font load, restyle, refresh and an
 * observed publisher change) reads the host once into a candidate, compiles against it with
 * its warnings held back, and commits only after the mount has drawn the result. A rejected
 * compile leaves the committed spec, options, host sample and measurement in place and
 * delivers none of its warnings.
 */
import type { CompileOptions, ThemeConfig } from '@opendata-ai/openchart-core';
import {
  type Appearance,
  type AppearanceOptions,
  readAppearance,
  redrawsAppearance,
  sameAppearance,
  watchAppearance,
} from './theme/appearance';
import type { HostSubscription } from './theme/contract';
import { newHostIssues, reportHostIssues } from './theme/publisher';

/** Mount options that receive theme and compile warnings. */
export type FlowDiagnosticOptions = Pick<CompileOptions, 'onDiagnostic' | 'onWarn'>;

/** Compile inputs a candidate contributes, with its warning sinks held until commit. */
export type FlowCompileOptions = Appearance<unknown>['compile'] & FlowDiagnosticOptions;

type Viewport = { width: number; height: number };

/** A compiled candidate the mount draws before calling `commit`. */
export interface FlowCompilation<S, L> {
  readonly appearance: Appearance<S>;
  readonly layout: L;
  /** Make the candidate the committed appearance and deliver its held warnings once. */
  commit(): void;
}

/** Committed appearance state for one flow mount. */
export interface FlowAppearance<S> {
  /** The candidate behind the view on screen, holding the raw spec and options. */
  readonly accepted: Appearance<S>;
  /**
   * Read the publisher scope for one action. Omitted options keep the committed ones, so a
   * refresh never clears an explicit option. The spec is always passed: an update's spec is
   * unchecked input, so a missing one must reach the compiler and be rejected, never be read
   * as the accepted spec.
   */
  prepare(spec: S, options?: AppearanceOptions): Appearance<S>;
  /** Rebind observer targets and only redraw a changed publisher sample. */
  refresh(): void;
  /**
   * Compile a candidate's concrete spec. Warnings wait for `commit`, and a redraw of the
   * committed inputs (a resize or font load) delivers none: they were reported when accepted.
   *
   * @throws Whatever `run` throws; nothing is committed or delivered.
   */
  compile<L>(
    candidate: Appearance<S>,
    viewport: Viewport,
    run: (spec: S, options: FlowCompileOptions) => L,
    authoredUpdate?: boolean,
  ): FlowCompilation<S, L>;
  /** Stop observing the host. Later calls to `compile` still work but never subscribe again. */
  dispose(): void;
}

type HeldCall = (options: FlowDiagnosticOptions) => void;

/** Sinks that record what a compile reports, mirroring only the sinks the mount was given. */
function holdDiagnostics(target: FlowDiagnosticOptions) {
  const calls: HeldCall[] = [];
  const sinks: FlowDiagnosticOptions = {};
  if (typeof target.onDiagnostic === 'function')
    sinks.onDiagnostic = (diagnostic) => calls.push((to) => to.onDiagnostic?.(diagnostic));
  if (typeof target.onWarn === 'function')
    sinks.onWarn = (message) => calls.push((to) => to.onWarn?.(message));
  return {
    sinks,
    deliver() {
      for (const call of calls) call(target);
    },
  };
}

/**
 * Create a flow mount's appearance from its creation inputs. The host must already carry the
 * family's root class so the first sample reads the cascade the mount will paint in.
 *
 * @param onObserved - Redraws with a candidate the host subscription sampled; called only
 *   when it differs from the committed appearance.
 */
export function createFlowAppearance<S extends { theme?: ThemeConfig }>(
  host: HTMLElement,
  spec: S,
  options: AppearanceOptions,
  diagnostics: FlowDiagnosticOptions,
  admitResize: () => boolean,
  onObserved: (candidate: Appearance<S>) => void,
): FlowAppearance<S> {
  let accepted = readAppearance(host, spec, options);
  let committed: Appearance<S> | undefined;
  let subscription: HostSubscription | undefined;
  let disposed = false;

  function observe(next: Appearance<S>) {
    // A late font is a resize. The lifecycle will sample again after the entrance.
    if (next.faces === accepted.faces || admitResize()) onObserved(next);
  }

  function commit(candidate: Appearance<S>, viewport: Viewport, deliver?: () => void) {
    const previous = committed;
    accepted = candidate;
    committed = candidate;
    deliver?.();
    reportHostIssues(
      { ...candidate, issues: newHostIssues(candidate, previous) },
      viewport,
      diagnostics,
    );
    if (disposed) return;
    // The first accepted view starts the subscription; later commits drop stale queued samples.
    if (subscription) subscription.rebind();
    else subscription = watchAppearance(host, () => accepted, observe);
  }

  return {
    get accepted() {
      return accepted;
    },
    prepare(nextSpec, nextOptions = accepted.options) {
      return readAppearance(host, nextSpec, nextOptions, accepted);
    },
    refresh() {
      if (disposed) return;
      const next = readAppearance(host, accepted.source, accepted.options, accepted);
      if (sameAppearance(accepted, next)) subscription?.rebind();
      else observe(next);
    },
    compile(candidate, viewport, run, authoredUpdate = false) {
      const held = holdDiagnostics(diagnostics);
      const repeat = !authoredUpdate && redrawsAppearance(candidate, committed);
      const layout = run(candidate.spec, { ...candidate.compile, ...held.sinks });
      return {
        appearance: candidate,
        layout,
        commit: () => commit(candidate, viewport, repeat ? undefined : held.deliver),
      };
    },
    dispose() {
      disposed = true;
      subscription?.dispose();
      subscription = undefined;
    },
  };
}

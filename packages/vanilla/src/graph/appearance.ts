/**
 * The committed appearance of one graph mount and the instance methods that change it.
 *
 * Publisher CSS, the explicit theme and dark mode are read once per action into a candidate,
 * compiled, handed to the renderer, and committed only once the renderer has applied it, so a
 * rejected spec leaves the previous view, appearance and subscription in place. The 2D canvas
 * renderer inside `createGraph()` and the registered 3D renderer share this one path.
 */
import type { GraphSpec } from '@opendata-ai/openchart-core';
import {
  type CompileOptions,
  compileGraph,
  type GraphCompilation,
} from '@opendata-ai/openchart-engine';
import { createFontWatch, layoutFontFamilies } from '../measure-text';
import {
  type Appearance,
  type AppearanceOptions,
  type AppearanceUpdate,
  appearanceOptions,
  readAppearance,
  sameAppearance,
  watchAppearance,
} from '../theme/appearance';
import type { HostSubscription } from '../theme/contract';
import { newHostIssues, reportHostIssues } from '../theme/publisher';
import type { GraphInstance, GraphMountOptions } from './mount-types';
import type { GraphRenderer, GraphShell } from './renderer-registry';
import { getContainerDimensions } from './shell';

/** Warning for an update whose spec would need the other renderer. */
export const DIMENSION_CHANGE_WARNING =
  'createGraph: update() cannot change dimensions; remount the graph';

type GraphLook = Appearance<GraphSpec>;

/** Appearance state for one graph mount, created before its renderer. */
export interface GraphAppearance {
  /** The accepted look: its `spec` is the authored spec with paint resolved for the host. */
  readonly committed: GraphLook;
  /**
   * Compile at the container's current size with `look`, defaulting to the candidate of the
   * action in progress, otherwise the committed look.
   *
   * @throws The compiler's validation error for an invalid spec.
   */
  compile(spec: GraphSpec, look?: GraphLook): GraphCompilation;
  /**
   * Complete the instance around a mounted renderer: the appearance methods, the dimension
   * guard, publisher subscription, webfont reflow and host diagnostics.
   */
  bind(renderer: GraphRenderer, shell: GraphShell, initial: GraphCompilation): GraphInstance;
}

/**
 * Read the publisher once for the initial render.
 *
 * @param warn - The mount's deduplicating sink for compiler warnings.
 */
export function createGraphAppearance(
  container: HTMLElement,
  spec: GraphSpec,
  options: GraphMountOptions | undefined,
  warn: (message: string) => void,
): GraphAppearance {
  let committed = readAppearance(container, spec, appearanceOptions(options));
  let candidate: GraphLook | undefined;
  // Compiler output of the action in progress, held until its render is accepted.
  let held: Array<() => void> | undefined;
  const report = (call: () => void) => (held ? held.push(call) : call());
  // Mount options are not validated: anything but a function means no structured listener,
  // and the engine falls back to `onWarn`.
  const onDiagnostic =
    typeof options?.onDiagnostic === 'function' ? options.onDiagnostic : undefined;
  const sinks: Pick<CompileOptions, 'onWarn' | 'onDiagnostic'> = {
    onWarn: (message) => report(() => warn(message)),
  };
  if (onDiagnostic) sinks.onDiagnostic = (diagnostic) => report(() => onDiagnostic(diagnostic));

  function compile(source: GraphSpec, look: GraphLook = candidate ?? committed): GraphCompilation {
    const { width, height } = getContainerDimensions(container);
    return compileGraph(source, {
      ...look.compile,
      width,
      height,
      watermark: options?.watermark,
      ...sinks,
    });
  }

  function bind(
    renderer: GraphRenderer,
    shell: GraphShell,
    initial: GraphCompilation,
  ): GraphInstance {
    const dimensions = initial.numDimensions;
    let destroyed = false;
    let reported: GraphLook | undefined;
    let subscription: HostSubscription | undefined;
    // A chrome webfont that lands after layout changes the line counts the header was
    // sized for, so it reflows like a resize.
    const watchFonts = createFontWatch(
      container,
      () => !destroyed,
      () => {
        container.dataset.ocFontsState = 'ready';
        resize();
      },
    );

    function commit(look: GraphLook, compilation: GraphCompilation): void {
      committed = look;
      shell.applyTheme(compilation.theme);
      watchFonts(layoutFontFamilies(look.family, compilation.chrome));
      // Publisher issues have no viewport until a render is accepted; report each new one once.
      const issues = newHostIssues(look, reported);
      reported = look;
      if (issues.length) reportHostIssues({ ...look, issues }, compilation.dimensions, options);
    }

    /**
     * Compile `look` and let `draw` apply it. Nothing is committed, and none of the compile's
     * warnings or diagnostics reported, when the render is rejected or either step throws.
     */
    function apply(look: GraphLook, draw: (compilation: GraphCompilation) => void): void {
      candidate = look;
      const calls: Array<() => void> = [];
      held = calls;
      try {
        const compilation = compile(look.spec, look);
        if (compilation.numDimensions !== dimensions) {
          warn(DIMENSION_CHANGE_WARNING);
          return;
        }
        draw(compilation);
        held = undefined;
        for (const call of calls) call();
        commit(look, compilation);
      } finally {
        candidate = undefined;
        held = undefined;
      }
    }

    function restyle(look: GraphLook): void {
      apply(look, (compilation) => {
        if (renderer.restyle) renderer.restyle(look.spec, compilation);
        else renderer.update(look.spec, compilation);
      });
    }

    /** Re-read the publisher for the committed inputs. */
    const sample = () => readAppearance(container, committed.source, committed.options, committed);

    function update(spec: GraphSpec, updateOptions?: AppearanceUpdate): void {
      if (destroyed) return;
      const explicit = appearanceOptions(
        (updateOptions as AppearanceUpdate | null | undefined)?.appearance,
        committed.options,
      );
      const look = readAppearance(container, spec, explicit, committed);
      apply(look, (compilation) => renderer.update(look.spec, compilation));
      subscription?.rebind();
    }

    function setTheme(next: AppearanceOptions): void {
      if (destroyed) return;
      const explicit = appearanceOptions(next, committed.options);
      restyle(readAppearance(container, committed.source, explicit, committed));
      subscription?.rebind();
    }

    function refreshTheme(): void {
      if (destroyed) return;
      const next = sample();
      if (!sameAppearance(committed, next)) restyle(next);
      subscription?.rebind();
    }

    function resize(): void {
      if (destroyed) return;
      const next = sample();
      if (!sameAppearance(committed, next)) restyle(next);
      renderer.resize();
      subscription?.rebind();
    }

    function destroy(): void {
      if (destroyed) return;
      destroyed = true;
      subscription?.dispose();
      subscription = undefined;
      renderer.destroy();
    }

    commit(committed, initial);
    // The registry rechecks liveness before each delivery, and destroy disposes this.
    subscription = watchAppearance(container, () => committed, restyle);

    // A registered renderer may implement its public methods on a class prototype.
    // Retain the receiver, including any private state, across appearance updates.
    return {
      search: renderer.search.bind(renderer),
      clearSearch: renderer.clearSearch.bind(renderer),
      getSearchMatches: renderer.getSearchMatches.bind(renderer),
      zoomToFit: renderer.zoomToFit.bind(renderer),
      zoomToNode: renderer.zoomToNode.bind(renderer),
      flyTo: renderer.flyTo.bind(renderer),
      centerAt: renderer.centerAt.bind(renderer),
      getCamera: renderer.getCamera.bind(renderer),
      selectNode: renderer.selectNode.bind(renderer),
      getSelectedNodes: renderer.getSelectedNodes.bind(renderer),
      highlight: renderer.highlight.bind(renderer),
      clearHighlight: renderer.clearHighlight.bind(renderer),
      getHighlight: renderer.getHighlight.bind(renderer),
      getLegend: renderer.getLegend.bind(renderer),
      setActiveCategories: renderer.setActiveCategories.bind(renderer),
      getActiveCategories: renderer.getActiveCategories.bind(renderer),
      update,
      setTheme,
      refreshTheme,
      resize,
      destroy,
      get entrancePlayed() {
        return renderer.entrancePlayed;
      },
    };
  }

  return {
    get committed() {
      return committed;
    },
    compile,
    bind,
  };
}

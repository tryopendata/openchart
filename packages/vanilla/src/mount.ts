import { activeAnnotationSource } from '@opendata-ai/openchart-core/internal';
import { createPlacementSession } from './interactions/placement';
import { type ReaderHostEvent, registerReaderHost } from './interactions/reader-arbitration';
import { wireRowHover } from './interactions/row-hover';
import { createRenderContext, pageIdScope } from './render-context';
import { canTransitionSpecShape } from './transition/gate';
import { captureEndpointExits } from './transition/labels';
import { reconcileSVG } from './transition/reconcile';
import { sampleLayout } from './transition/scene';
/**
 * Mount API: the main entry point for vanilla JS usage.
 *
 * createChart() takes a container, spec, and options, compiles the chart,
 * renders it as SVG, sets up responsive resizing, tooltip interaction
 * (mouse/touch/keyboard), keyboard navigation between data points,
 * and returns a ChartInstance with update/resize/export/destroy methods.
 */

import type {
  ChartInput,
  ChartLayout,
  DataRow,
  ElementRef,
  LayerInput,
  SequenceSpec,
} from '@opendata-ai/openchart-core';
import { isLayerSpec } from '@opendata-ai/openchart-core';
import type { SequenceTarget } from '@opendata-ai/openchart-engine';
import { resolveLayerTheme } from '@opendata-ai/openchart-engine';
import { assertChartInput } from '@opendata-ai/openchart-engine/internal';
import { cancelAnimations, computeAnimationDuration } from './animation';
import { samePlainData, snapshotPlainData } from './binding/plain-data';
import { checkReplacement, type ReplacementCheck } from './binding/types';
import { type SequenceBinding, sequenceKey } from './sequence/bridge';
import {
  type Appearance,
  type AppearanceOptions,
  appearanceOptions,
  readAppearance,
  sameAppearance,
} from './theme/appearance';
import { readPaint } from './theme/paint';

type AppearanceCandidate = Appearance<ChartInput | LayerInput> & {
  notes?: SequenceSpec['annotations'];
  noteIssues?: Appearance<ChartInput>['unresolved'];
};

import { createEditSession } from './chart-editing';
import { createChartExporter } from './chart-export';
import { createChartSizer } from './chart-sizing';
import { createEntranceLifecycle } from './entrance-lifecycle';
import {
  type CrosshairController,
  createHoverEmphasis,
  createScreenReaderTable,
  wireAnchorDrag,
  wireAnnotationDrag,
  wireAnnotationLabelDrag,
  wireChartEvents,
  wireChromeDrag,
  wireConnectorEndpointDrag,
  wireEndpointLabelHover,
  wireKeyboardNav,
  wireLegendDrag,
  wireLegendInteraction,
  wireMirrorHalfLabelHover,
  wireTooltipEvents,
  wireVoronoiTooltipEvents,
} from './interactions';
import { createFontWatch, layoutFontFamilies } from './measure-text';
import { prefersReducedMotion } from './motion/tween';
import {
  type ChartInstance,
  type InteractionMode,
  type MountOptions,
  resolveInteractionMode,
  type SelectOptions,
  type UpdateOptions,
} from './mount-types';
import {
  createChartPlaybackHost,
  isPlaybackSpec,
  playbackStripHeight,
} from './playback/chart-playback-host';
import { observeResize } from './resize-observer';
import type { EntranceHandle } from './scatter-canvas/entrance';
import { wireCanvasInteractions } from './scatter-canvas/interactions';
import { createScatterCanvasLayer, type ScatterCanvasLayer } from './scatter-canvas/layer';
import { createSequenceHost } from './sequence/host';
import { createSeriesSearch, type SeriesSearchController } from './series-search';
import { createSeriesVisibility } from './series-visibility';
import { renderChartSVG } from './svg-renderer';
import type { HostSample, HostSubscription } from './theme/contract';
import { newHostIssues, reportHostIssues } from './theme/publisher';
import { subscribeHostTheme } from './theme/subscription';
import { clearThemeProperties, stampThemeProperties } from './theme-tokens';
import { createTooltipManager, type TooltipManager } from './tooltip';
import { canTransition, runTransition, type TransitionHandle } from './transition';
import { createYouDrawIt, type YouDrawItController } from './you-draw-it';

export {
  type ChartInstance,
  type ExportOptions,
  type InteractionMode,
  type MountOptions,
  resolveInteractionMode,
  type SelectOptions,
  type UpdateOptions,
} from './mount-types';

// ---------------------------------------------------------------------------
// Series search helpers
// ---------------------------------------------------------------------------

function fieldColor(spec: ChartInput) {
  const color = spec.encoding?.color;
  return color && typeof color === 'object' && 'field' in color ? color : undefined;
}

/** The authored encoding.color.highlight as an array (empty when unset). */
function authoredHighlight(spec: ChartInput | LayerInput): string[] {
  if (isLayerSpec(spec)) return [];
  const raw = fieldColor(spec)?.highlight;
  if (raw == null) return [];
  return Array.isArray(raw) ? [...raw] : [raw];
}

// Compile the controlled highlight with the data. Restyling afterward would
// cancel the transition that update just started.
function withHighlight(spec: ChartInput | LayerInput, values?: readonly string[] | null) {
  if (values !== null && (!Array.isArray(values) || !values.every((v) => typeof v === 'string')))
    return spec;
  if (isLayerSpec(spec)) return spec;
  const color = fieldColor(spec);
  if (!color) return spec;
  const next = { ...color };
  if (values?.length) next.highlight = [...values];
  else if (next.highlight) delete next.highlight;
  else return spec;
  const highlighted = { ...spec };
  highlighted.encoding = { ...spec.encoding, color: next };
  return highlighted;
}

/** True when the spec enables the series search input. */
function wantsSeriesSearch(spec: ChartInput | LayerInput): boolean {
  if (isLayerSpec(spec)) return false;
  return !!spec.seriesSearch;
}

/** True when the spec enables the "you draw it" interactive format. */
function wantsYouDrawIt(spec: ChartInput | LayerInput): boolean {
  if (isLayerSpec(spec)) return false;
  return !!spec.youDrawIt;
}

/** Whether a layout draws any marks (a chart mounted before its data arrives has none). */
function layoutHasMarks(layout: ChartLayout): boolean {
  if (layout.marks.length > 0) return true;
  return !!layout.facet?.panels.some((panel) => panel.marks.length > 0);
}

// ---------------------------------------------------------------------------
// Main API
// ---------------------------------------------------------------------------

/**
 * Create a chart instance from a spec and mount it into a container.
 */
export function createChart<TData extends DataRow = DataRow>(
  container: HTMLElement,
  spec: ChartInput<TData> | LayerInput<TData>,
  options?: MountOptions,
): ChartInstance {
  if (!spec || typeof spec !== 'object') assertChartInput(spec);
  let currentSpec: ChartInput | LayerInput = spec;
  function capture(look: AppearanceCandidate) {
    const copies = new WeakMap<object, unknown>();
    const saved = snapshotPlainData({ source: look.source, spec: look.spec }, copies);
    return { copies, data: look.source.data, look: { ...look, ...saved } };
  }

  function inspectionSpec(source: ChartInput | LayerInput) {
    // Readers use the array to identify a revision and individual rows to
    // distinguish identical observations. Reuse them only while unchanged.
    return input.data && source.data !== input.data && samePlainData(input.data, source.data)
      ? { ...source, data: input.data }
      : source;
  }

  function detachEditedRows() {
    if (!input.data || samePlainData(input.data, currentSpec.data)) return;
    // Reuse the row copies from acceptance even for marks that still reference
    // the caller's rows. Do not render or cancel interactions on a refusal.
    currentLayout = snapshotPlainData(currentLayout, input.copies);
    input.data = undefined;
  }

  let interaction = resolveInteractionMode(options);
  let selectable = interaction !== 'read';
  let editing = interaction === 'edit';
  if (options?.interaction === 'edit' && !options.onEdit) {
    console.warn(
      "[openchart] interaction: 'edit' was set without an onEdit handler; edit gestures will run but their transactions have no sink.",
    );
  }
  let currentLayout: ChartLayout;
  let svgElement: SVGElement | null = null;
  let tooltipManager: TooltipManager | null = null;
  let disconnectResize: (() => void) | null = null;
  let hostSubscription: HostSubscription | undefined;
  // Canvas mark layer, present only while currentLayout.markRenderMode is
  // 'canvas'. render() is a full teardown/rebuild, so StrictMode double-mounts
  // and resizes need no canvas-specific handling beyond destroying it here.
  let canvasLayer: ScatterCanvasLayer | null = null;
  let canvasEntrance: EntranceHandle | null = null;
  // Playback for a spec with encoding.time; its controller is null otherwise.
  const playback = createChartPlaybackHost({ container, editing });
  let warnedCanvasEditMode = false;
  let srTableWrapper: HTMLElement | null = null;
  let destroyed = false;
  let isDragging = false;
  let pendingRender = false;
  let pendingThemeRender = false;
  // A restyle or publisher sample that the next compile applies and commits. It waits here
  // while a drag defers the render, and a sequence-bound chart takes it on its next reflow.
  let pendingAppearance: AppearanceCandidate | undefined;
  let pendingHighlight: ChartInput | undefined;
  let activeSlice: CrosshairController | null = null;
  let gestureWidth = 0;

  // Animation state
  // The entrance is owed until a render has marks to show (entrance.claim): a
  // chart mounted empty (data still loading) enters on the first update that
  // brings data.
  // Waiting (held until seen): resizes and updates re-render at once and
  // re-arm the paused entrance on the new SVG. Playing: resizes defer and
  // replay after it settles; updates snap.
  const entrance = createEntranceLifecycle({
    onDeferredResize: () => resize(),
    suppressEntrance: options?.suppressEntrance,
  });

  // Data-update transition state
  let transitionHandle: TransitionHandle | null = null;

  // Set when webfonts have loaded and a recompile is owed to reflect final font
  // metrics. The next render() that actually recompiles flips
  // data-oc-fonts-state to 'ready' and clears this. Deferring the flip (rather
  // than setting it right after resize()) keeps the attribute honest when the
  // entrance animation makes resize() defer to pendingResize.
  let fontsReloadPending = false;

  const sizer = createChartSizer(container, { reservedHeight: playbackStripHeight });
  const visibility = createSeriesVisibility();
  let sequenceMode: 'moving' | 'settled' | undefined;
  const sequence = createSequenceHost(
    {
      container,
      canPlay: () => !selectable && !destroyed,
      paintIssues: () => ({ base: accepted.unresolved, annotations: accepted.noteIssues ?? [] }),
      layout: () => readerEvent('layout'),
      install(target, mode) {
        sequenceMode = mode;
        const moving = mode === 'moving';
        render(
          false,
          moving ? { ...target.layout, marks: target.drawMarks } : target.layout,
          true,
          false,
          target,
        );
        return svgElement!;
      },
    },
    sizer.restore,
    options,
  );

  // Series search state. The control persists across renders (so focus and
  // chips survive the re-render each selection triggers); the baseline is the
  // authored encoding.color.highlight, captured before setHighlight mutates
  // currentSpec, so clearing the search restores it exactly.
  let seriesSearch: SeriesSearchController | null = null;
  let searchBaseline: string[] = authoredHighlight(currentSpec);
  let editSuppressWarned = false;

  // "You draw it" state. The controller persists across renders so the reader's
  // in-progress guess (and revealed state) survive the re-render each resize
  // triggers; update() re-syncs geometry and re-wires pointer capture.
  let youDrawIt: YouDrawItController | null = null;
  let ydiEditSuppressWarned = false;

  // Apply the root class before sampling so the publisher read sees the cascade the chart
  // paints in.
  container.classList.add('oc-root');

  // The initial sample is taken once here and reused by every sizing pass of the first render.
  const themeOf = (value: ChartInput | LayerInput) =>
    isLayerSpec(value) ? resolveLayerTheme(value) : value?.theme;
  function withCompanion(
    look: AppearanceCandidate,
    binding?: SequenceBinding | null,
  ): AppearanceCandidate {
    const annotations = binding?.[sequenceKey]?.annotations;
    if (!annotations?.length) return look;
    const notes = readPaint(
      container,
      { theme: themeOf(look.spec), annotations },
      look.theme,
      look,
    );
    return {
      ...look,
      notes: notes.spec.annotations,
      noteIssues: notes.unresolved,
      paintKey: JSON.stringify([look.paintKey, notes.paintKey]),
    };
  }
  let accepted = withCompanion(
    readAppearance(
      container,
      currentSpec,
      {
        theme: options?.theme,
        darkMode: options?.darkMode,
      },
      undefined,
      themeOf,
    ),
    options?.sequence,
  );
  let input = capture(accepted);
  let reportedSample: HostSample | undefined;
  /** The explicit options the next action applies: a queued restyle wins over the committed one. */
  const effectiveStyle = () => (pendingAppearance ?? accepted).options;
  const sample = (
    style: AppearanceOptions = effectiveStyle(),
    source = currentSpec,
    binding: SequenceBinding | null | undefined = sequence.binding,
  ) => withCompanion(readAppearance(container, source, style, accepted, themeOf), binding);
  let renderGen = 0;
  // Initial render publishes nothing; hooks read `instance.layout` after creation.
  let mounted = false;

  // Teardown for everything one render wires up. render() runs it before
  // rebuilding and destroy() runs it on the way out, newest first.
  let readerOwnsNavigation = false;
  let disposeNavigation: (() => void) | undefined;
  let restoreNavigation: (() => void) | undefined;
  const readerListeners = new Set<(event: ReaderHostEvent) => void>();
  const readerEvent = (kind: ReaderHostEvent['kind']) => {
    for (const listener of [...readerListeners]) listener({ kind });
  };
  let unregisterReaderHost: (() => void) | undefined;
  const renderDisposers: Array<() => void> = [];
  function track(dispose: () => void): void {
    renderDisposers.push(dispose);
  }
  function disposeRender(): void {
    // Release the entrance before the layer that owns its point buffers.
    canvasEntrance?.cancel();
    canvasEntrance = null;
    cancelAnimations(svgElement);
    for (let dispose = renderDisposers.pop(); dispose; dispose = renderDisposers.pop()) dispose();
    tooltipManager?.destroy();
    tooltipManager = null;
    srTableWrapper?.remove();
    srTableWrapper = null;
  }

  // ---------------------------------------------------------------------------
  // Compilation
  // ---------------------------------------------------------------------------

  /**
   * Whether layouts reserve every callout's note lines: an edit that pins a
   * label or changes which labels fold into notes must not resize the figure.
   * seriesSearch suppresses edit gestures, so it has nothing to protect.
   */
  function reservesNoteBand(candidate: ChartInput | LayerInput): boolean {
    return editing && !wantsSeriesSearch(candidate);
  }

  function compile(
    candidate = currentSpec,
    look: AppearanceCandidate = accepted,
    runtime = true,
    stableNoteBand = reservesNoteBand(candidate),
    sizingOnly = false,
    renderer = options?.renderer,
  ): ChartLayout {
    const compiler = playback.compilerFor(look.spec);
    const source = runtime && !compiler && !sizingOnly ? inspectionSpec(look.spec) : look.spec;
    return sizer.compile(
      runtime ? visibility.apply(source) : source,
      {
        ...look.compile,
        renderer,
        watermark: options?.watermark,
        // The accepted plan reports chart warnings once, after sizing has converged.
        onWarn: sizingOnly ? () => {} : options?.onWarn,
        onDiagnostic: sizingOnly ? () => {} : options?.onDiagnostic,
        stableNoteBand,
      },
      compiler,
    );
  }

  function toggleSeriesVisibility(series: string): boolean {
    const hidden = visibility.toggle(currentSpec, currentLayout, series);
    if (hidden === null) return false;
    render();
    return hidden;
  }

  // ---------------------------------------------------------------------------
  // Selection & text editing
  // ---------------------------------------------------------------------------

  let editRevision = options?.revision;
  function newEditSession() {
    const session = createEditSession({
      container,
      options,
      selectable,
      editing,
      spec: () => currentSpec,
      layout: () => currentLayout,
      pinnedLayout: (spec) => compile(spec, sample(accepted.options, spec), true, undefined, true),
      svg: () => svgElement,
      destroyed: () => destroyed,
    });
    session.setRevision(editRevision);
    return session;
  }
  let edits = newEditSession();
  const placement = createPlacementSession({
    root: container,
    emit: (gesture) => edits.emit(gesture),
    onToolChange: (tool) => options?.onPlacementToolChange?.(tool),
  });

  // ---------------------------------------------------------------------------
  // Render cycle
  // ---------------------------------------------------------------------------

  const watchFonts = createFontWatch(
    container,
    () => !destroyed,
    () => {
      fontsReloadPending = true;
      playback.invalidate();
      resize();
    },
  );

  function render(
    retainScene = false,
    prepared?: ChartLayout,
    suppressEntrance = false,
    replayEntrance = false,
    target?: SequenceTarget,
  ): void {
    const retainedSVG = retainScene ? svgElement : null;
    const focusedMark = svgElement?.querySelector('.oc-mark-focused')?.getAttribute('data-mark-id');
    if (isDragging) {
      pendingRender = true;
      return;
    }

    if (!prepared && sequenceMode) {
      doUpdate(currentSpec, undefined, false, true);
      return;
    }
    const moving = sequenceMode === 'moving';
    const look = prepared ? undefined : (pendingAppearance ?? accepted);
    const nextLayout = prepared ?? compile(currentSpec, look);

    // Cancel any in-progress data-update transition
    if (transitionHandle) {
      transitionHandle.cancel();
      transitionHandle = null;
    }

    // Cancel any in-progress entrance before tearing down. A render while the
    // entrance waits to be seen (resize, font reload, highlight, update)
    // re-arms it on the new SVG.
    const wasWaiting = entrance.reset();
    disposeRender();
    edits.detach();
    if (!retainedSVG) svgElement?.remove();

    currentLayout = nextLayout;
    if (look) {
      accepted = look;
      pendingAppearance = undefined;
    }
    // Recorded for the ResizeObserver's self-induced-resize guard.
    sizer.rendered(currentLayout);
    const hasMarks = layoutHasMarks(currentLayout);
    // Edit mode is an authoring surface that re-mounts often: no entrance. A playback
    // chart's motion is the playback itself.
    const shouldAnimate = entrance.claim(
      hasMarks,
      !sequenceMode &&
        !!currentLayout.animation?.enter &&
        (!editing || replayEntrance) &&
        !isPlaybackSpec(currentSpec) &&
        (!suppressEntrance || wasWaiting),
    );
    const crosshair = !!currentLayout.crosshair;

    // Canvas mark mode: the canvas is created BEFORE the SVG so DOM order puts
    // it underneath (both are positioned, so DOM order decides paint order).
    const canvasMode = currentLayout.markRenderMode === 'canvas';
    if (canvasMode) {
      const layer = createScatterCanvasLayer(container, currentLayout);
      canvasLayer = layer;
      renderDisposers.push(() => {
        layer.destroy();
        canvasLayer = null;
      });
      // Compatible updates keep the SVG in place, so appending the new canvas
      // would paint its opaque background over the retained chrome and axes.
      if (retainedSVG) container.insertBefore(canvasLayer.canvas, retainedSVG);
      canvasLayer.repaint();

      // Point marks are pixels on a canvas, not selectable elements, so
      // per-mark edit selection is unavailable. Annotation, chrome, and legend
      // editing still work -- those stay in the SVG. Warned once per mount.
      if (!warnedCanvasEditMode && selectable) {
        warnedCanvasEditMode = true;
        console.warn(
          'openchart: canvas mark mode does not support per-mark edit selection. ' +
            'Annotation, chrome, and legend editing still work. ' +
            "Pass renderer: 'svg' to createChart() if you need to select individual points.",
        );
      }
    }

    const sceneHost = retainedSVG ? document.createElement('div') : container;
    svgElement = renderChartSVG(currentLayout, sceneHost, {
      context: createRenderContext({ ids: pageIdScope }),
      animate: shouldAnimate,
      interactive: !moving,
      plotClip: moving || target?.layout !== sequence.base ? target?.plotClip : undefined,
      crosshair,
      canvasMarks: canvasMode,
    });
    if (retainedSVG && svgElement) {
      reconcileSVG(retainedSVG, svgElement);
      svgElement = retainedSVG;
    }
    if (svgElement) {
      playback.render({
        svg: svgElement,
        layout: currentLayout,
        spec: accepted.spec,
        darkMode: currentLayout.theme.isDark,
      });
    }
    tooltipManager = moving ? null : createTooltipManager(container);

    // Canvas hit-testing replaces per-element listeners for point marks.
    // wireTooltipEvents below still runs and is simply inert for points --
    // canvas mode emits no [data-mark-id] circles for it to bind to.
    if (canvasMode && canvasLayer && tooltipManager) {
      track(
        wireCanvasInteractions({
          layer: canvasLayer,
          svg: svgElement,
          tooltipDescriptors: currentLayout.tooltipDescriptors,
          tooltipManager,
          options,
        }),
      );
    }

    // Shared hover language: mark hover, legend hover and the crosshair all
    // route through this one controller so they cannot contradict each other.
    const hoverEmphasis = createHoverEmphasis(svgElement, currentLayout);
    track(() => hoverEmphasis.destroy());

    const wireNavigation = () => {
      if (!svgElement || !tooltipManager || readerOwnsNavigation || destroyed) return;
      const cleanups: Array<() => void> = [];
      // Playback tooltips read the playhead; the voronoi index would hold base positions.
      const playing = isPlaybackSpec(currentSpec);
      cleanups.push(
        playing
          ? playback.wireTooltips(svgElement, tooltipManager, hoverEmphasis)
          : wireTooltipEvents(
              svgElement,
              currentLayout.tooltipDescriptors,
              tooltipManager,
              hoverEmphasis,
            ),
      );
      const crosshairController = playing
        ? null
        : wireVoronoiTooltipEvents(svgElement, currentLayout, tooltipManager, hoverEmphasis);
      activeSlice = crosshairController;
      if (crosshairController) cleanups.push(() => crosshairController.cleanup());
      const keyboardEditing = !wantsSeriesSearch(currentSpec) && editing;
      if (!currentLayout.a11y.hidden && !keyboardEditing)
        cleanups.push(
          wireKeyboardNav(
            svgElement,
            container,
            playing
              ? playback.tooltipDescriptors(svgElement, currentLayout.tooltipDescriptors)
              : currentLayout.tooltipDescriptors,
            tooltipManager,
            currentLayout,
            {
              crosshair: crosshairController,
              onFocus: options?.onMarkFocus,
              initialMarkId: focusedMark,
            },
          ),
        );
      disposeNavigation = () => {
        activeSlice = null;
        for (const cleanup of cleanups.splice(0)) cleanup();
        tooltipManager?.hide();
        hoverEmphasis.clear();
        disposeNavigation = undefined;
      };
    };
    restoreNavigation = wireNavigation;
    wireNavigation();
    track(() => {
      disposeNavigation?.();
      restoreNavigation = undefined;
    });
    if (!moving) {
      track(wireEndpointLabelHover(svgElement, hoverEmphasis));
      track(wireMirrorHalfLabelHover(svgElement, hoverEmphasis));
    }

    if (
      options?.rowHover &&
      !editing &&
      !('layer' in currentSpec) &&
      (typeof currentSpec.mark === 'string' ? currentSpec.mark : currentSpec.mark.type) === 'bar' &&
      !currentSpec.encoding.color
    ) {
      track(wireRowHover(svgElement, container, currentLayout));
    }

    // seriesSearch and edit mode are mutually exclusive per instance: when
    // the spec enables seriesSearch, edit interactions are suppressed
    // (search wins -- the engine already reserved the search band).
    const editSuppressed = wantsSeriesSearch(currentSpec);
    if (editSuppressed && !editSuppressWarned && selectable) {
      editSuppressWarned = true;
      console.warn(
        '[openchart] seriesSearch and edit mode are mutually exclusive; edit interactions are disabled while seriesSearch is enabled.',
      );
    }

    const authoredAnnotations = activeAnnotationSource(currentSpec, currentLayout.dimensions.width);
    const notePath = (index: number) =>
      target?.annotationPaths?.[index] ?? `${authoredAnnotations.path}/${index}`;
    for (const el of svgElement.querySelectorAll('[data-annotation-index]'))
      el.setAttribute(
        'data-annotation-path',
        notePath(Number(el.getAttribute('data-annotation-index'))),
      );
    for (const el of svgElement.querySelectorAll('[data-note-spec-index]'))
      el.setAttribute('data-note-path', notePath(Number(el.getAttribute('data-note-spec-index'))));

    // The sequence owns visibility for the lifetime of a companion.
    if (sequenceMode) {
      for (const entry of svgElement.querySelectorAll('.oc-legend-entry[role=button]')) {
        entry.setAttribute('aria-disabled', 'true');
        entry.removeAttribute('tabindex');
      }
    } else {
      track(
        wireLegendInteraction(
          svgElement,
          currentLayout,
          toggleSeriesVisibility,
          options?.onLegendToggle,
          hoverEmphasis,
        ),
      );
    }

    // Wire chart event handlers (mark click/hover/leave, annotation click)
    if (
      !moving &&
      (options?.onMarkClick ||
        options?.onMarkHover ||
        options?.onMarkLeave ||
        options?.onAnnotationClick)
    ) {
      const specAnnotations = target?.annotations ?? authoredAnnotations.annotations;
      track(wireChartEvents(svgElement, currentLayout, specAnnotations, options));
    }

    // Shared setDragging callback for all drag handlers
    const setDragging = (dragging: boolean) => {
      if (dragging) {
        gestureWidth = sizer.dimensions(currentSpec).width;
        playback.pause();
      }
      isDragging = dragging;
      if (!dragging && pendingRender && !destroyed) {
        pendingRender = false;
        const themeRender = pendingThemeRender;
        pendingThemeRender = false;
        render(themeRender, undefined, themeRender);
      }
    };

    const dragAnnotations = authoredAnnotations.annotations;

    // Wire annotation drag editing
    if (!editSuppressed && editing) {
      track(
        wireAnnotationDrag(
          svgElement,
          dragAnnotations,
          edits.emit,
          setDragging,
          currentLayout,
          currentSpec,
        ),
      );
    }

    // Wire all edit drag handlers in edit mode
    if (!editSuppressed && editing) {
      const onEditFn = edits.emit;

      track(
        wireConnectorEndpointDrag(
          svgElement,
          dragAnnotations,
          onEditFn,
          setDragging,
          currentLayout,
          currentSpec,
        ),
      );
      track(wireAnnotationLabelDrag(svgElement, dragAnnotations, onEditFn, setDragging));

      if (currentLayout.xInvert && currentLayout.yInvert) {
        track(wireAnchorDrag(svgElement, dragAnnotations, currentLayout, onEditFn, setDragging));
      }

      track(wireChromeDrag(svgElement, currentSpec, onEditFn, setDragging));
      track(wireLegendDrag(svgElement, currentSpec, onEditFn, setDragging));
    }

    // Wire selection and keyboard selection/edit events in select and edit modes
    if (!editSuppressed && selectable) {
      edits.attach(svgElement);
    }
    if (editing && svgElement instanceof SVGSVGElement) {
      placement.attach(svgElement, currentLayout);
      track(() => placement.detach());
    }

    // Create hidden data table for screen readers (not when the author hid
    // the chart from assistive technology)
    if (
      !moving &&
      !currentLayout.a11y.hidden &&
      (!('a11y' in currentSpec) || currentSpec.a11y?.table !== false)
    ) {
      srTableWrapper = createScreenReaderTable(currentLayout, container);
    }

    // Mount/refresh the series search overlay on its reserved band. Created
    // once and kept across renders so typing focus and chips survive the
    // re-render each selection triggers.
    if (currentLayout.seriesSearch) {
      if (!seriesSearch) {
        seriesSearch = createSeriesSearch({ container, onChange: handleSearchChange });
      }
      seriesSearch.update(currentLayout.seriesSearch, svgElement);
    } else if (seriesSearch) {
      if (wantsSeriesSearch(currentSpec)) {
        // The layout stripped the band (e.g. hidden chrome mode at cramped
        // sizes) but the spec still wants search: keep the control and its
        // chips, just hide it until the band comes back.
        seriesSearch.hide();
      } else {
        seriesSearch.destroy();
        seriesSearch = null;
      }
    }

    // Mount/refresh the "you draw it" overlay. Created once and kept across
    // renders so the reader's in-progress guess survives each resize's
    // re-render. Mutually exclusive with selection/editing: outside read mode,
    // youDrawIt is disabled (warn once) per plans 11/17's rule.
    const ydiEditConflict = wantsYouDrawIt(currentSpec) && selectable;
    if (ydiEditConflict && !ydiEditSuppressWarned) {
      ydiEditSuppressWarned = true;
      console.warn(
        "[openchart] youDrawIt and edit mode are mutually exclusive; youDrawIt is disabled unless interaction is 'read'.",
      );
    }
    if (currentLayout.youDrawIt && !ydiEditConflict) {
      if (!youDrawIt) {
        youDrawIt = createYouDrawIt({ container, onReveal: options?.onReveal });
      }
      youDrawIt.update(currentLayout.youDrawIt, svgElement as SVGSVGElement);
    } else if (youDrawIt) {
      if (wantsYouDrawIt(currentSpec) && !ydiEditConflict) {
        // Layout stripped the config (e.g. empty data at this size) but the
        // spec still wants it: keep the controller (and its guess), just hide.
        youDrawIt.hide();
      } else {
        youDrawIt.destroy();
        youDrawIt = null;
      }
    }

    // Apply container classes for CSS variable scoping and dark mode
    container.classList.add('oc-root');
    container.classList.toggle('oc-dark', accepted.darkMode);

    // Stamp resolved theme as CSS custom properties on the container
    // so CSS consumers read from the same source of truth as the JS engine.
    stampThemeProperties(container, currentLayout.theme, 'chart');

    // Arm the entrance on first render (or re-arm it while still waiting to be
    // seen). It holds paused until the chart scrolls into view, and only then
    // do the canvas entrance and the cleanup (getAnimations promises and the
    // fallback timer) start.
    if (shouldAnimate && svgElement && currentLayout.animation?.enter) {
      const svg = svgElement;
      const animation = currentLayout.animation;
      const enter = animation.enter!;
      const layer = canvasMode ? canvasLayer : null;
      // Canvas points have no CSS to pause: hold them transparent instead.
      if (layer && enter.trigger !== 'mount' && !prefersReducedMotion()) layer.holdEntrance();
      entrance.arm({
        container,
        root: svg,
        trigger: enter.trigger,
        // Canvas mode animates points on the canvas scheduler, not via CSS, so
        // the cleanup timer must be told how long that actually takes. The
        // DOM-counting estimate sees no point elements and would fire early.
        onPlay: () => {
          if (!layer) return undefined;
          canvasEntrance = layer.playEntrance(enter);
          if (!canvasEntrance) return undefined;
          return {
            // Take the longer of the two clocks: the SVG side still animates
            // axes, chrome, and annotations on its own schedule.
            totalMs: Math.max(
              computeAnimationDuration(svg),
              canvasEntrance.totalMs + (animation.annotationDelay ?? 0) + 500,
            ),
            canvasFinished: canvasEntrance.finished,
          };
        },
        onSettled: () => {
          canvasEntrance = null;
        },
      });
    }
    // Bump the render generation so tests (and consumers) can observe every
    // full recompile, including the post-font-load one.
    renderGen += 1;
    container.dataset.ocRenderGen = String(renderGen);
    // The sequence flushes this after painting and before notifying subscribers.
    if (!sequenceMode) readerEvent('layout');

    // This render recompiled with the loaded webfonts, so the layout now
    // reflects final font metrics. Publish 'ready' only now (not right after
    // the fonts-ready resize(), which may have deferred to pendingResize while
    // the entrance animation was still running).
    if (fontsReloadPending) {
      fontsReloadPending = false;
      container.dataset.ocFontsState = 'ready';
    }
    sizer.report(currentLayout);
    reportNewHostIssues();
    watchFonts(layoutFontFamilies(accepted.family, currentLayout.chrome));
    if (mounted && !moving && typeof options?.onLayoutChange === 'function')
      options.onLayoutChange(currentLayout);
  }

  /** CSS issues have no viewport until a layout commits; report each new one once. */
  function reportNewHostIssues(): void {
    const sample = accepted;
    if (sample === reportedSample) return;
    const issues = newHostIssues(sample, reportedSample);
    reportedSample = sample;
    if (issues.length) reportHostIssues({ ...sample, issues }, currentLayout.dimensions, options);
  }

  // ---------------------------------------------------------------------------
  // Public API methods
  // ---------------------------------------------------------------------------

  function cancelDrag() {
    if (!isDragging) return;
    pendingRender = false;
    pendingThemeRender = false;
    svgElement?.dispatchEvent(new Event('oc-cancel-drag'));
  }

  function canReplay() {
    return (
      !destroyed && !sequenceMode && currentLayout.animation?.enter && !isPlaybackSpec(currentSpec)
    );
  }

  function replayEntrance(): void {
    if (!canReplay()) return;
    edits.flush();
    if (!canReplay()) return;
    cancelDrag();
    entrance.owe();
    render(false, undefined, false, true);
  }

  function setInteraction(mode: InteractionMode): void {
    if (destroyed || mode === interaction) return;
    edits.flush();
    if (destroyed) return;
    cancelDrag();
    const selected = edits.selected;
    const leavingEdit = editing;
    edits.destroy();
    interaction = mode;
    selectable = mode !== 'read';
    editing = mode === 'edit';
    edits = newEditSession();
    edits.setSelection(selectable ? selected : null);
    if (leavingEdit && !editing && placement.getTool()) {
      placement.setTool(null);
      options?.onPlacementToolChange?.(null);
    }
    if (selectable) sequence.session?.resetForEdit();
    if (!destroyed) render(true, undefined, true);
  }

  function update(newSpec: ChartInput | LayerInput, updateOpts?: UpdateOptions): undefined | false {
    if (doUpdate(withHighlight(newSpec, updateOpts?.highlight), updateOpts, false) === false)
      return false;
  }

  /**
   * Re-render with a new spec and start a MANUAL transition the caller drives via
   * `handle.step(elapsedMs)`. Returns the handle, or null when no transition
   * applies (unchanged shape, first render, etc. — the render already swapped
   * instantly). Used by headless frame capture (GIF export of a spec-swap
   * stepper) to sample the update tween deterministically. No rAF runs.
   * A playback chart pauses first and gets null: it has no update tween.
   */
  function beginManualUpdate(newSpec: ChartInput | LayerInput): TransitionHandle | null {
    if (destroyed || sequenceMode) return null;
    playback.pause();
    return doUpdate(newSpec, undefined, true) || null;
  }

  // Only the same settled destination can carry a keyboard or pointer slice.
  function commitSequence(commit: () => void, reflow: boolean) {
    const focus = reflow && activeSlice?.focusedMark;
    if (!focus || container.querySelector<HTMLElement>('[role=tooltip]')?.style.display !== 'block')
      return commit();
    // Responsive clipping can insert or remove dates before the active slice.
    const field = currentSpec.encoding?.x?.field;
    if (!field) return commit();
    const emphasis = activeSlice!.emphasisKey;
    commit();
    activeSlice?.restoreSlice(field, focus.datum[field], emphasis);
  }

  function doUpdate(
    newSpec: ChartInput | LayerInput,
    updateOpts: UpdateOptions | undefined,
    manual: boolean,
    layoutOnly = false,
  ): TransitionHandle | null | false {
    if (destroyed) return null;

    edits.flush();
    if (destroyed) return null;
    // A controlled host may commit the flushed nudge synchronously.
    if (layoutOnly) newSpec = pendingHighlight ?? currentSpec;
    if (!newSpec || typeof newSpec !== 'object') assertChartInput(newSpec);
    if (isDragging && layoutOnly && sizer.dimensions(currentSpec).width === gestureWidth) {
      pendingRender = true;
      return null;
    }
    const look = layoutOnly
      ? (pendingAppearance ?? accepted)
      : sample(
          appearanceOptions(updateOpts?.appearance, effectiveStyle()),
          newSpec,
          updateOpts?.sequence,
        );
    // A refused edit leaves any work queued by the active drag intact.
    if (layoutOnly) {
      pendingAppearance = undefined;
      pendingHighlight = undefined;
    }
    const binding = updateOpts?.sequence;
    const bound = binding !== null && (!!sequenceMode || binding !== undefined);
    const draft = layoutOnly ? undefined : capture(look);
    // Ordinary marks expose the authored rows for inspection. A sequence or
    // playback also retains its compiled plan, so build it on private rows.
    const candidate = draft && (bound || isPlaybackSpec(newSpec)) ? draft.look : look;
    let nextLayout: ChartLayout;
    try {
      nextLayout = compile(newSpec, candidate, layoutOnly, reservesNoteBand(newSpec), bound);
    } catch (cause) {
      if (!layoutOnly) detachEditedRows();
      if (!bound || !layoutOnly) throw cause;
      sequence.suspend(cause);
      return null;
    }
    const commit = bound
      ? sequence.stage(candidate.spec, sizer.options, binding, layoutOnly, candidate.notes)
      : undefined;
    if (commit === null) {
      detachEditedRows();
      return false;
    }
    pendingAppearance = undefined;
    pendingHighlight = undefined;
    cancelDrag();

    const prevSpec = currentSpec;
    const prevLayout = currentLayout;
    const entranceWasRunning = entrance.playing;
    const settledAnnotations = edits.takeSettled(prevLayout, layoutOnly);
    if (draft) input = draft;
    accepted = draft?.look ?? look;
    if (!layoutOnly) hostSubscription?.rebind();
    // Capture only after compilation succeeds, before render() cancels the
    // current motion. A rejected edit must not leave geometry for a later update.
    const snapshot = transitionHandle?.running ? transitionHandle.snapshot() : undefined;
    if (updateOpts && Object.hasOwn(updateOpts, 'revision')) {
      editRevision = updateOpts.revision;
      edits.setRevision(editRevision);
    }
    currentSpec = accepted.source;
    if (!layoutOnly) {
      visibility.clear();
    }
    // The new spec is the source of truth: re-capture the authored highlight
    // baseline and drop any search selections layered on the previous spec.
    if (!layoutOnly) {
      searchBaseline = authoredHighlight(newSpec);
      seriesSearch?.setSelected([]);
    }
    // A new spec re-arms the conflict warnings (youDrawIt/edit and
    // seriesSearch/edit) so a newly-introduced conflict warns once again.
    ydiEditSuppressWarned = false;
    editSuppressWarned = false;
    if (updateOpts && 'selectedElement' in updateOpts) {
      edits.setSelection(updateOpts.selectedElement);
    }
    if (commit) {
      commitSequence(commit, layoutOnly);
      return null;
    }
    if (sequenceMode) {
      sequence.destroy();
      sequenceMode = undefined;
      render(false, nextLayout);
      return null;
    }
    // An update while the entrance still waits to be seen re-arms it on the
    // new data (the common "mount empty, update when the fetch resolves"
    // case); one while it plays snaps.
    const retainScene = canTransitionSpecShape(prevSpec, newSpec);
    const endpointExits =
      retainScene && !layoutOnly && nextLayout.animation?.update && svgElement
        ? captureEndpointExits(svgElement, nextLayout)
        : undefined;
    render(retainScene, nextLayout);

    // After render, check if we can run a smooth transition instead of the
    // instant swap that render() already performed.
    // A resize re-layout snaps: it never tweens.
    if (
      !layoutOnly &&
      svgElement &&
      !isPlaybackSpec(newSpec) &&
      canTransition({
        prevLayout,
        nextLayout: currentLayout,
        prevSpec,
        nextSpec: newSpec,
        isFirstRender: false,
        // The render above may have armed the entrance (re-armed while
        // waiting, or the first render with marks): it owns the motion.
        entranceInFlight: entranceWasRunning || entrance.waiting || entrance.playing,
      })
    ) {
      const handle = runTransition({
        svg: svgElement as SVGSVGElement,
        prevLayout,
        nextLayout: currentLayout,
        animation: currentLayout.animation!,
        fromSnapshot: snapshot,
        endpointExits,
        settledAnnotations,
        manual,
        // render() above already rebuilt the layer for the NEXT layout, so this
        // is the destination-mode layer the tween writes into.
        canvas: canvasLayer ?? undefined,
        onComplete: () => {
          transitionHandle = null;
        },
      });
      // Keep the sampled scene available to readers for both clocks. Manual
      // callers still own step/cancel; a cancelled handle is ignored by sampling.
      transitionHandle = handle;
      return handle;
    }
    return null;
  }

  function resize(): void {
    if (destroyed) return;
    // A resize, including the one after webfonts load, reads the publisher once. Every
    // sizing pass of this reflow, or of the render it defers to, uses that read.
    queueHostSample(sample());
    hostSubscription?.rebind();
    // Waiting to be seen: nothing is moving yet, so re-render now (render()
    // re-arms the paused entrance on the new SVG). This also lets the webfont
    // reload publish data-oc-fonts-state='ready' without a scroll.
    if (entrance.waiting) {
      render(false, undefined, false, editing);
      return;
    }
    // Canvas mode cancels the entrance and re-renders immediately instead of
    // deferring. The SVG is fluid (`.oc-chart { width: 100% }`) while the
    // canvas is sized in fixed layout pixels, so deferring would leave the
    // two layers visibly out of register for the rest of the entrance.
    if (entrance.playing && canvasEntrance) {
      entrance.drop();
      canvasEntrance.cancel();
      canvasEntrance = null;
      render();
      return;
    }
    if (!entrance.admitResize()) return;
    doUpdate(currentSpec, undefined, false, true);
  }

  /**
   * Apply a search selection change: the effective highlight is the authored
   * baseline plus the selected values, so clearing every chip restores the
   * authored highlight exactly. Fires onHighlightChange on every change.
   */
  function handleSearchChange(selected: string[]): void {
    const merged = [...searchBaseline];
    for (const v of selected) {
      if (!merged.includes(v)) merged.push(v);
    }
    setHighlight(merged.length > 0 ? merged : null);
    options?.onHighlightChange?.(merged);
  }

  /** Queue a newer publisher sample for the next compile. Returns false when nothing changed. */
  function queueHostSample(next: AppearanceCandidate): boolean {
    if (sameAppearance(next, pendingAppearance ?? accepted)) return false;
    pendingAppearance = next;
    return true;
  }

  /**
   * Restyle in place from the queued appearance without replaying the entrance. A drag defers
   * the render to its end; a sequence-bound chart takes it through its reflow.
   */
  function restyle(): void {
    const restoreHover = captureHover();
    if (sequenceMode) {
      const generation = renderGen;
      doUpdate(currentSpec, undefined, false, true);
      // A slice the reader is stepping through keeps its own tooltip.
      if (generation !== renderGen && !(activeSlice && activeSlice.currentIndex >= 0))
        restoreHover();
      return;
    }
    playback.invalidate();
    if (isDragging) pendingThemeRender = true;
    try {
      render(true, undefined, true);
    } catch (error) {
      // The previous view stays; drop the restyle so a later render cannot commit it.
      pendingAppearance = undefined;
      throw error;
    }
    if (!isDragging) restoreHover();
  }

  /** Apply a publisher sample from an explicit refresh or the host subscription. */
  function applyHostSample(sample: AppearanceCandidate): void {
    if (
      destroyed ||
      (sample.faces !== accepted.faces && !entrance.admitResize()) ||
      !queueHostSample(sample)
    )
      return;
    restyle();
  }

  /** Remember the hovered series or mark so a restyle can show the same emphasis and tooltip. */
  function captureHover(): () => void {
    const hoveredSeries = svgElement
      ?.querySelector('.oc-legend-entry--hover')
      ?.getAttribute('data-legend-label');
    const hoveredMark = svgElement?.querySelector('.oc-mark--hover')?.getAttribute('data-mark-id');
    return () => {
      if (!svgElement || !tooltipManager || !(hoveredSeries || hoveredMark)) return;
      const mark = [...svgElement.querySelectorAll('[data-mark-id]')].find((element) => {
        const id = element.getAttribute('data-mark-id');
        return (
          id &&
          currentLayout.tooltipDescriptors.has(id) &&
          (hoveredSeries
            ? element.getAttribute('data-series') === hoveredSeries
            : id === hoveredMark)
        );
      });
      const id = mark?.getAttribute('data-mark-id');
      const content = id ? currentLayout.tooltipDescriptors.get(id) : undefined;
      if (!mark || !content) return;
      const emphasis = createHoverEmphasis(svgElement, currentLayout);
      if (hoveredSeries) emphasis.setSeries(hoveredSeries);
      else emphasis.setMark(mark);
      const bounds = mark.getBoundingClientRect();
      const containerBounds = container.getBoundingClientRect();
      tooltipManager.show(
        content,
        bounds.left + bounds.width / 2 - containerBounds.left,
        bounds.top - containerBounds.top,
      );
    };
  }

  function setHighlight(values: readonly string[] | null): void {
    if (destroyed) return;
    const spec = pendingHighlight ?? currentSpec;
    const next = withHighlight(spec, values);
    if (next === spec || isLayerSpec(next)) return;
    // This action edits only highlight. Keep the settled colors, including any
    // publisher reads already queued by a deferred render.
    const highlighted = (look: AppearanceCandidate) => ({
      ...look,
      source: next,
      spec: withHighlight(look.spec, values),
    });
    if (pendingAppearance) pendingAppearance = highlighted(pendingAppearance);
    if (sequenceMode) {
      pendingAppearance ??= highlighted(accepted);
      pendingHighlight = next;
      doUpdate(next, undefined, false, true);
    } else {
      currentSpec = next;
      accepted = highlighted(accepted);
      render();
    }
  }

  const doExport = createChartExporter(() => {
    // A file carries the figure a reader sees, not the editor's empty note reserve. A
    // playback chart exports the frame on screen.
    const settled =
      sequence.base ??
      (reservesNoteBand(currentSpec) ? compile(currentSpec, accepted, true, false) : currentLayout);
    return {
      svgElement,
      canvasLayer,
      currentLayout: playback.frameLayout(settled) ?? settled,
      currentSpec,
      playback: playback.exportSource(settled),
      unresolved: accepted.unresolved,
    };
  });

  function destroy(): void {
    edits.flush();
    if (destroyed) return;
    destroyed = true;
    sequence.destroy();
    sequenceMode = undefined;
    readerEvent('destroy');
    unregisterReaderHost?.();
    readerListeners.clear();

    // Cancel any in-progress data-update transition
    if (transitionHandle) {
      transitionHandle.cancel();
      transitionHandle = null;
    }
    entrance.destroy();
    disposeRender();
    playback.destroy();
    edits.destroy();
    placement.destroy();
    if (seriesSearch) {
      seriesSearch.destroy();
      seriesSearch = null;
    }
    if (youDrawIt) {
      youDrawIt.destroy();
      youDrawIt = null;
    }
    if (disconnectResize) {
      disconnectResize();
      disconnectResize = null;
    }
    hostSubscription?.dispose();
    hostSubscription = undefined;
    svgElement?.remove();
    svgElement = null;
    container.classList.remove('oc-dark');
    clearThemeProperties(container);
    container.classList.remove('oc-root');
  }

  if (options?.sequence !== undefined || isPlaybackSpec(currentSpec)) accepted = input.look;
  // Validate the base first. A refused companion leaves an ordinary chart.
  if (options?.sequence !== undefined) {
    compile(currentSpec, accepted, false, undefined, true);
    const attach = sequence.stage(
      accepted.spec,
      sizer.options,
      options.sequence,
      false,
      accepted.notes,
    );
    if (attach) attach();
    else render(false, undefined, true);
  } else render();
  accepted = input.look;
  currentSpec = accepted.source;
  mounted = true;

  // Subscribe only once the chart exists. Deliveries arrive after the document batches its
  // reads, so a commit here never reads the host again.
  hostSubscription = subscribeHostTheme(container, {
    mode: () => effectiveStyle().darkMode,
    sample: () => sample(),
    commit: applyHostSample,
  });

  // Set up responsive resize
  if (options?.autoResize !== false) {
    disconnectResize = observeResize(container, (width, height) => {
      if (sizer.shouldResize(width, height) || sequence.session?.blocked) resize();
    });
  }

  const instance: ChartInstance &
    ReplacementCheck<ChartInput | LayerInput, UpdateOptions, MountOptions> = {
    [checkReplacement]({ spec, appearance, structure, cues }) {
      if (cues.sequence == null) return true;
      // Stage at the proposed renderer and measured size, without committing
      // the candidate or interrupting the current playhead.
      const look = sample(appearance, spec, cues.sequence);
      compile(spec, look, false, undefined, true, structure?.renderer ?? 'auto');
      return sequence.stage(look.spec, sizer.options, cues.sequence, false, look.notes) !== null;
    },
    get sequence() {
      return sequence.session?.controller ?? null;
    },
    setInteraction,
    getInteraction: () => interaction,
    setPlacementTool(tool) {
      if (editing) placement.setTool(tool);
    },
    getPlacementTool: () => placement.getTool(),
    update,
    refreshTheme(): void {
      if (destroyed) return;
      applyHostSample(sample());
      hostSubscription?.rebind();
    },
    setTheme(next: Pick<MountOptions, 'theme' | 'darkMode'>): void {
      if (destroyed) return;
      pendingAppearance = sample(appearanceOptions(next, effectiveStyle()));
      restyle();
      hostSubscription?.rebind();
    },
    beginManualUpdate,
    resize,
    replayEntrance,
    hasEntered: () => entrance.entered,
    sampleLayout: () =>
      playback.frameLayout() ??
      sampleLayout(
        currentLayout,
        transitionHandle?.running ? transitionHandle.snapshot() : undefined,
      ),
    export: doExport,
    destroy,
    get layout() {
      return playback.frameLayout() ?? currentLayout;
    },
    get playback() {
      return playback.controller;
    },
    getSelectedElement(): ElementRef | null {
      return edits.selected;
    },
    select(ref: ElementRef, options?: SelectOptions): void {
      if (destroyed) return;
      edits.select(ref, options);
    },
    deselect(): void {
      if (destroyed) return;
      edits.deselect();
    },
    get isTextEditing(): boolean {
      return edits.isTextEditing;
    },
    setHighlight,
    resetDrawing(): void {
      if (destroyed) return;
      youDrawIt?.reset();
    },
    revealDrawing(): void {
      if (destroyed) return;
      youDrawIt?.reveal();
    },
  };
  unregisterReaderHost = registerReaderHost(instance, {
    sequenceMode: () => sequenceMode,
    isEditing: () => selectable || edits.isTextEditing,
    getSpec: () => inspectionSpec(currentSpec),
    acceptedCopy: <T extends object>(value: T) => input.copies.get(value) as T | undefined,
    suspendNavigation() {
      readerOwnsNavigation = true;
      disposeNavigation?.();
      return () => {
        readerOwnsNavigation = false;
        if (!destroyed) restoreNavigation?.();
      };
    },
    subscribe(listener) {
      readerListeners.add(listener);
      return () => {
        readerListeners.delete(listener);
      };
    },
  });
  return instance;
}

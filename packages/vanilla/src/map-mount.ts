import type { GeoLabelAffine, GeoLabelOverlay } from '@opendata-ai/openchart-core';
import { type ReaderHostEvent, registerReaderHost } from './interactions/reader-arbitration';
import { layoutScale, layoutSize } from './layout-size';
import {
  createMapLabelInventory,
  type LabelInventoryOptions,
  mergeGeoLabelInventory,
} from './map-label-inventory';
import {
  describeGeoLabelInventory,
  mapLabelAffine,
  projectAcceptedGeoOverlay,
  renderGeoLabelOverlay,
  resolveMapLabelOverlay,
} from './map-labels';
import { cameraForGeoView, createMapViewCameras } from './map-view-camera';
import {
  applyGeoDetailVisibility,
  findGeoViewScene,
  geoViewMapLayout,
  renderGeoViewNotes,
} from './map-view-renderer';
import { createRenderContext, pageIdScope } from './render-context';
/**
 * Map mount API: the main entry point for vanilla JS map usage.
 *
 * createGeoMap() takes a container, GeoMapSpec, and options, compiles the
 * map, renders it as SVG, sets up responsive resizing, tooltip interaction,
 * and returns a GeoMapInstance with update/resize/export/destroy.
 */

import type {
  CompileOptions,
  DarkMode,
  GeoMapLayout,
  GeoMapSpec,
  ThemeConfig,
  TooltipContent,
} from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { cancelAnimations } from './animation';
import { createEntranceLifecycle } from './entrance-lifecycle';
import type { LossyExportOptions, SVGExportOptions } from './export';
import type { GIFExportOptions } from './export-gif';
import {
  captureMarkFocus,
  type NavigableMark,
  restoreMarkFocus,
  wireMarkNavigation,
} from './interactions/mark-navigation';
import { createMountAppearance, type DiagnosticSinks } from './map-appearance';
import {
  animateMapCamera,
  applyMapCamera,
  cameraForTarget,
  clampMapCamera,
  ensureMapClip,
  FOCUS_DIM_OPACITY,
  focusTargetForFeatures,
  type GeoMapCameraOptions,
  resolveMapZoom,
} from './map-camera';
import { createMapHostHeight } from './map-host-height';
import { restoreLineHover, scopeLineFocusKey, wireLineInteractions } from './map-line-interaction';
import { clearLineEntrance, lineCasingFor } from './map-lines';
import { renderMapGraphic } from './map-renderer';
import { captureMapSnapshot, runMapFillTransition } from './map-transition';
import { createMapZoomController, type MapZoomController } from './map-zoom';
import { createFontWatch, layoutFontFamilies } from './measure-text';
import { prefersReducedMotion } from './motion/tween';
import type { MountOptions } from './mount-types';
import { geoMapPlaybackAdapter } from './playback/map-adapters';
import {
  FEATURE_UNDERLAY_CLASS,
  featurePaintAnchor,
  featurePaintGroup,
} from './playback/map-feature-paint';
import { withMapPointPaths } from './playback/map-frames';
import { createMapPlaybackHost } from './playback/map-playback-host';
import type { PlaybackController } from './playback/types';
import { observeResize } from './resize-observer';
import { assertExportRequest, exportSettled } from './settled-export';
import { assertStaticPaintResolved } from './static-paint';
import type { Camera } from './story/camera-math';
import { storyMotion } from './story/tween';
import {
  type Appearance,
  type AppearanceUpdate,
  appearanceOptions,
  sameAppearance,
} from './theme/appearance';
import { createTooltipManager, type TooltipManager } from './tooltip';

/**
 * A stable string for a resolved focus, used to detect focus changes between
 * `update()` calls. Includes the full target rect so a points focus
 * (which has empty ids) still re-fits when the fitted cluster moves; ids alone
 * would miss that. `null` focus -> null (no camera target).
 */
function focusSignature(focus: GeoMapLayout['focus']): string | null {
  if (!focus) return null;
  const t = focus.target;
  const ids = focus.ids.map(String).sort().join(',');
  return `${ids}|${t.x},${t.y},${t.width},${t.height},${t.padding}`;
}

function hasLineMarks(layout: GeoMapLayout): boolean {
  if (layout.lineMarks.length > 0) return true;
  return Boolean(layout.views?.some((view) => (view.lineMarks?.length ?? 0) > 0));
}

/**
 * Whether a map has anything to enter with: points, lines, or features that aren't
 * all holes in a color join (a choropleth mounted before its data arrives).
 */
function layoutHasContent(layout: GeoMapLayout): boolean {
  if (layout.pointMarks.length > 0 || hasLineMarks(layout)) return true;
  return layout.features.some((feature) => !feature.noData);
}

/**
 * Where a raised mark came from, so leaving puts it back.
 *
 * SVG has no z-index: moving a hovered mark to the end of its group draws it
 * over its neighbours. That changes paint order,
 * which the entrance animation and the border meshes both depend on, so the
 * original next sibling is remembered and restored on leave.
 */
const markOrigin = new WeakMap<Element, Element | null>();
type PaintSibling = '.oc-map-feature' | '.oc-map-line';

/**
 * The next mark after `el`, skipping transient feature crossfade underlays.
 */
function nextPaintSibling(el: Element, selector: PaintSibling): Element | null {
  let next = el.nextElementSibling;
  while (next && !next.matches(selector)) next = next.nextElementSibling;
  return next;
}

function raiseMark(el: Element, svg: SVGElement, selector: PaintSibling): void {
  // Re-appending restarts the element's CSS entrance keyframe. While the map is
  // still animating in, keep paint order and settle for the outline class
  // alone -- a hover this early is worth less than the entrance stuttering.
  // Under reduced motion oc-animate stays on but nothing plays.
  if (svg.classList.contains('oc-animate') && !prefersReducedMotion()) return;
  const parent = el.parentNode;
  if (!parent || el === parent.lastChild) return;
  if (!markOrigin.has(el)) {
    markOrigin.set(el, nextPaintSibling(el, selector));
  }
  parent.append(...(selector === '.oc-map-feature' ? featurePaintGroup(el) : [el]));
  if (selector === '.oc-map-line' && el.parentElement) {
    const casing = lineCasingFor(el.parentElement, el.getAttribute('data-line-key') ?? '');
    if (casing) casing.parentElement?.append(casing);
  }
}

function restoreMarkOrder(el: Element, selector: PaintSibling): void {
  const parent = el.parentNode;
  if (!parent || !markOrigin.has(el)) return;
  const next = markOrigin.get(el) ?? null;
  markOrigin.delete(el);
  const group = selector === '.oc-map-feature' ? featurePaintGroup(el) : [el];
  if (next && next.parentNode === parent) {
    const anchor = selector === '.oc-map-feature' ? featurePaintAnchor(next) : next;
    for (const element of group) parent.insertBefore(element, anchor);
  } else if (!next) {
    parent.append(...group);
  }
  if (selector === '.oc-map-line' && el.parentElement) {
    const layer = el.parentElement;
    const casing = lineCasingFor(layer, el.getAttribute('data-line-key') ?? '');
    if (!casing?.parentElement) return;
    // Inspectable zero-width lines have no casing. Find the next painted line.
    let sibling = el.nextElementSibling;
    let anchor: SVGPathElement | null = null;
    while (sibling && !anchor) {
      anchor = lineCasingFor(layer, sibling.getAttribute('data-line-key') ?? '');
      sibling = sibling.nextElementSibling;
    }
    casing.parentElement.insertBefore(casing, anchor);
  }
}

function setLineHitTesting(svg: SVGElement, enabled: boolean): void {
  for (const hit of svg.querySelectorAll('.oc-map-line-hit')) {
    hit.setAttribute('pointer-events', enabled ? 'stroke' : 'none');
  }
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type GeoMapMarkEvent = {
  kind: 'feature' | 'point' | 'line';
  id: string | number;
  name?: string;
  data: Record<string, unknown> | null;
  viewId?: string;
  layerId?: string;
};

export interface GeoMapCameraChangeMeta {
  viewId: string;
}

export interface GeoMapMountOptions {
  /** Skip an entrance that already played on the instance being replaced. */
  suppressEntrance?: boolean;
  /** Optional host for the visible Map places and notes disclosure. */
  labelInventory?: LabelInventoryOptions;
  /** Theme overrides. */
  theme?: ThemeConfig;
  /** Dark mode setting: "auto" (system pref), "force", or "off". */
  darkMode?: DarkMode;
  /** Observe container resizing. Defaults to true. */
  autoResize?: boolean;
  /** Show the OpenChart watermark. Defaults to true. */
  watermark?: boolean;
  /** Show tooltips on hover. Defaults to true. */
  tooltip?: boolean;
  /** Callback when a feature, line or point is clicked. */
  onMarkClick?: (event: GeoMapMarkEvent) => void;
  /** Callback when a feature, line or point is hovered (null on mouse leave). */
  onMarkHover?: (event: GeoMapMarkEvent | null) => void;
  /**
   * Called whenever the camera moves: reader zoom/pan (`geo.zoom`), the
   * imperative camera API, and focus changes. Fires on every frame of an
   * animated move. `cx`/`cy` are the view center in map-frame units, `k` the
   * zoom factor (1 = full map).
   */
  onCameraChange?: (camera: Camera, meta?: GeoMapCameraChangeMeta) => void;
  /**
   * Receives warnings once a render, update, restyle or resize is accepted, including
   * unusable publisher CSS when `onDiagnostic` is absent. A rejected update reports nothing.
   */
  onWarn?: CompileOptions['onWarn'];
  /** Receives structured theme diagnostics, including unusable publisher CSS, in place of `onWarn`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
}

export interface GeoMapInstance {
  /** Replace the disclosure host without resetting the camera or map. */
  setLabelInventory(options?: LabelInventoryOptions): void;
  /**
   * Re-compile and re-render with a new spec. A present `options.appearance` replaces both
   * theme overrides and dark mode in the same change; `{}` clears them.
   * @throws If the spec is invalid. The map keeps its view, appearance, camera and playback.
   */
  update(spec: GeoMapSpec, options?: AppearanceUpdate): void;
  /** Replace theme overrides and dark mode without replaying the entrance. */
  setTheme(options: Pick<MountOptions, 'theme' | 'darkMode'>): void;
  /**
   * Re-read publisher CSS on the host and restyle when it changed, keeping the camera,
   * playback, focus and explicit options. For changes the map can't observe: stylesheet
   * loads, CSSOM edits and selectors on anything but the host's and its ancestors' attributes.
   */
  refreshTheme(): void;
  /** Whether a replacement can skip the entrance. */
  hasEntered(): boolean;
  /** Re-compile at current container dimensions. */
  resize(): void;
  /** Export the map. */
  export(
    format: 'svg' | 'svg-with-fonts' | 'png' | 'jpg' | 'webp' | 'gif',
    options?: LossyExportOptions | SVGExportOptions | GIFExportOptions,
  ): string | Promise<Blob> | Promise<string>;
  /** Remove all DOM elements and disconnect observers. */
  destroy(): void;
  /** The current compiled layout. */
  readonly layout: GeoMapLayout;
  /** Playback controls for a spec with a time channel; null when the spec has none. */
  readonly playback: PlaybackController | null;
  /** Zoom to one or more features by ID. */
  zoomTo(featureId: string | number | Array<string | number>, opts?: GeoMapCameraOptions): void;
  /** Pan to a feature keeping the current zoom level. */
  panTo(featureId: string | number, opts?: GeoMapCameraOptions): void;
  /** Fit the camera to an arbitrary bounding box, or reset to full view if no target. */
  fitBounds(
    target?: { x: number; y: number; width: number; height: number; padding?: number },
    opts?: GeoMapCameraOptions,
  ): void;
  /** Reset the camera to the full map view. */
  resetView(opts?: GeoMapCameraOptions): void;
  /** Get a snapshot of the current camera state. */
  getCamera(viewId?: string): Camera;
  /** Defensive snapshots of every current view camera, including root. */
  getCameras(): Readonly<Record<string, Camera>>;
  /** Set the camera to an exact state (no animation). */
  setCamera(camera: Camera, options?: { viewId?: string }): void;
}

/** Tween length for button, key, and double-click zoom steps. */
const USER_ZOOM_MS = 250;

// ---------------------------------------------------------------------------
// Main API
// ---------------------------------------------------------------------------

function renderMapLabels(
  graphic: SVGElement,
  layout: GeoMapLayout,
  overlay: GeoLabelOverlay,
): void {
  // The live camera paints below the graphic. Keep labels below its chrome.
  renderGeoLabelOverlay(graphic, layout, overlay, undefined, (layer) =>
    graphic.insertBefore(layer, graphic.firstChild),
  );
}

/**
 * Create a map instance from a spec and mount it into a container.
 */
export function createGeoMap(
  container: HTMLElement,
  spec: GeoMapSpec,
  options?: GeoMapMountOptions,
): GeoMapInstance {
  let currentSpec = spec;
  let currentLayout: GeoMapLayout;
  let destroyed = false;
  let readerOwned = false;
  const readerListeners = new Set<(event: ReaderHostEvent) => void>();
  const emitReader = (kind: ReaderHostEvent['kind']) => {
    for (const listener of readerListeners) listener({ kind });
  };
  let unregisterReader: (() => void) | undefined;
  const labelInventory = createMapLabelInventory(container, options?.labelInventory);
  let acceptedOverlay: GeoLabelOverlay | undefined;
  let acceptedAffine: GeoLabelAffine = { k: 1, tx: 0, ty: 0 };
  let labelSettleFrame: number | null = null;
  let labelGesture = false;
  function cancelLabelSettle() {
    if (labelSettleFrame !== null) cancelAnimationFrame(labelSettleFrame);
    labelSettleFrame = null;
  }
  function settleLabels() {
    cancelLabelSettle();
    if (destroyed || !graphicElement) return;
    if (currentLayout.views) {
      for (const view of currentLayout.views) settleViewLabels(view.viewId);
      refreshViewInventory();
      return;
    }
    acceptedOverlay = resolveMapLabelOverlay(currentLayout, currentCamera);
    acceptedAffine = mapLabelAffine(currentCamera, currentLayout);
    if (acceptedOverlay) renderMapLabels(graphicElement, currentLayout, acceptedOverlay);
    labelInventory.update(graphicElement, acceptedOverlay?.inventory ?? [], currentLayout.theme);
  }
  function scheduleLabelSettle() {
    if (!currentLayout.labels || labelGesture || cameraTween || labelSettleFrame !== null) return;
    labelSettleFrame = requestAnimationFrame(() => {
      labelSettleFrame = null;
      settleLabels();
    });
  }

  // DOM
  let svgElement: SVGSVGElement | null = null;
  let graphicElement: SVGElement | null = null;

  // Subsystems
  let tooltipManager: TooltipManager | null = null;
  let cleanupTooltipEvents: (() => void) | null = null;
  let disconnectResize: (() => void) | null = null;

  // Animation state
  let fillTransitionHandle: { cancel: () => void } | null = null;
  // Owed until a render has something to show (entrance.claim): a choropleth
  // mounted before its data arrives enters on the first update that brings some.
  // Waiting (held until seen): every re-render re-arms it on the new SVG.
  // Playing: resizes defer and replay after it settles; updates snap.
  const entrance = createEntranceLifecycle({
    suppressEntrance: options?.suppressEntrance,
    onDeferredResize: () => resize(),
  });
  // Re-shows the hovered mark's tooltip; playback calls it when the period changes.
  let refreshHoveredTooltip: (() => void) | null = null;
  // Where the open tooltip is anchored, relative to the SVG, for re-renders.
  let tooltipAnchor: { x: number; y: number } | null = null;
  // The symbol point under the pointer; points carry no hover class to query for.
  let hoveredPoint: Element | null = null;
  let hoveredLine: { element: Element; pointer: boolean } | null = null;
  let cleanupRestoredLineMove: (() => void) | null = null;
  let suppressHoverEvents = false;
  // A time spec's motion is the playback itself: no entrance, no update tween.
  const playback = createMapPlaybackHost(
    container,
    {
      ...geoMapPlaybackAdapter,
      compilePlayback: (spec, options) =>
        withMapPointPaths(geoMapPlaybackAdapter.compilePlayback(spec, options)),
    },
    { onPeriodChange: () => refreshHoveredTooltip?.() },
  );

  // Camera state
  let currentCamera: Camera = { cx: 0, cy: 0, k: 1 };
  let currentFocusIds: Array<string | number> | null = null;
  let cameraTween: ReturnType<typeof animateMapCamera> | null = null;
  const viewOverlays = new Map<string, { overlay: GeoLabelOverlay; affine: GeoLabelAffine }>();
  const viewCameras = createMapViewCameras(
    (viewId, cam) => {
      if (!svgElement) return;
      const view = currentLayout.views?.find((view) => view.viewId === viewId);
      if (!view) return;
      const scene = findGeoViewScene(svgElement, viewId);
      if (!scene) return;
      const frame = geoViewMapLayout(currentLayout, view);
      applyMapCamera(scene, cam, frame);
      applyGeoDetailVisibility(scene, cam.k);
      const accepted = viewOverlays.get(viewId);
      if (accepted)
        renderGeoLabelOverlay(
          scene,
          frame,
          projectAcceptedGeoOverlay(
            accepted.overlay,
            accepted.affine,
            mapLabelAffine(cam, frame),
            frame,
          ),
        );
      insetZoomControllers.get(viewId)?.onCamera();
      emitReader('camera');
      options?.onCameraChange?.({ ...cam }, { viewId });
    },
    (viewId) => {
      settleViewLabels(viewId);
      refreshViewInventory();
    },
  );
  function settleViewLabels(viewId: string) {
    if (!svgElement) return;
    const view = currentLayout.views?.find((view) => view.viewId === viewId);
    if (!view) return;
    const frame = geoViewMapLayout(currentLayout, view),
      cam = viewId === 'root' ? currentCamera : viewCameras.get(viewId);
    const overlay = resolveMapLabelOverlay(frame, cam);
    if (!overlay) {
      viewOverlays.delete(viewId);
      return;
    }
    viewOverlays.set(viewId, { overlay, affine: mapLabelAffine(cam, frame) });
    const scene = findGeoViewScene(svgElement, viewId);
    if (scene) renderGeoLabelOverlay(scene, frame, { ...overlay, notes: [] });
  }
  function refreshViewInventory() {
    if (graphicElement && currentLayout.views)
      renderGeoViewNotes(
        graphicElement,
        currentLayout,
        new Map([...viewOverlays].map(([id, value]) => [id, value.overlay])),
      );
    if (graphicElement)
      labelInventory.update(
        graphicElement,
        mergeGeoLabelInventory(
          [...viewOverlays.values()].flatMap((value) => value.overlay.inventory),
        ),
        currentLayout.theme,
      );
  }

  // Reader zoom/pan (geo.zoom). Created lazily on the first render with zoom on.
  let zoomController: MapZoomController | null = null;
  const insetZoomControllers = new Map<string, MapZoomController>();
  function syncInsetZoomControllers() {
    const views = currentLayout.views?.filter((view) => view.viewId !== 'root') ?? [];
    const ids = new Set(views.map((view) => view.viewId));
    for (const [id, controller] of insetZoomControllers)
      if (!ids.has(id)) {
        controller.destroy();
        insetZoomControllers.delete(id);
      }
    for (const view of views) {
      let controller = insetZoomControllers.get(view.viewId);
      if (!controller) {
        const id = view.viewId;
        controller = createMapZoomController({
          container,
          viewId: id,
          viewLabel: view.label?.lines.map((line) => line.text).join(' ') ?? id,
          getSvg: () => svgElement,
          getScene: () => (svgElement ? findGeoViewScene(svgElement, id) : null),
          getFocusTarget: () => (svgElement ? findGeoViewScene(svgElement, id) : null),
          getLayout: () => geoViewMapLayout(currentLayout, viewCameras.view(id)),
          getConfig: () => resolveMapZoom(currentSpec.geo?.zoom),
          getCamera: () => viewCameras.get(id),
          setCamera: (camera) => viewCameras.set(id, camera, false),
          animateCamera: (camera) => driveInset(id, camera, USER_ZOOM_MS),
          reset: () => {
            const view = viewCameras.view(id);
            driveInset(id, cameraForGeoView({ ...view, focus: null }), USER_ZOOM_MS);
          },
          hideTooltip,
          onGestureStart() {
            labelGesture = true;
            emitReader('gesture-start');
          },
          onGestureEnd() {
            labelGesture = false;
            viewCameras.settle(id);
            emitReader('gesture-end');
          },
        });
        insetZoomControllers.set(id, controller);
      }
      controller.onRender(false);
    }
  }

  // Track whether this is the first render (for snap-to-focus).
  let isFirstRender = true;

  // Set when webfonts have loaded and a recompile is owed.
  let fontsReloadPending = false;

  // The root class goes on first so the publisher sample reads the cascade the map paints in.
  container.classList.add('oc-map-root');
  // Raw spec and options stay on the appearance for later samples; compiles use its copy.
  const look = createMountAppearance(
    container,
    spec,
    { theme: options?.theme, darkMode: options?.darkMode },
    { onWarn: options?.onWarn, onDiagnostic: options?.onDiagnostic },
  );
  let renderGen = 0;

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  let isAutoHeight: boolean | null = null;
  const mapHostHeight = createMapHostHeight(container);

  function getContainerDimensions(candidate = currentSpec): { width: number; height: number } {
    const rect = layoutSize(container);
    const width = Math.max(rect.width || 600, 100);

    if (isAutoHeight === null && (rect.width > 0 || rect.height > 0)) {
      isAutoHeight = rect.height === 0 && rect.width > 0;
    }
    const hostHeight = isAutoHeight === false ? mapHostHeight.measure(rect.height) : 0;

    // The spec sizes the SVG. Keep the host measurement latched for when that size is removed.
    // It is unchecked here: a null or missing root sizes nothing, and the compiler rejects it.
    if (typeof candidate?.height === 'number') return { width, height: candidate.height };

    // Explicit host height is a hard budget: return it as-is so the
    // compiler keeps the SVG inside its box.
    if (hostHeight > 0) {
      // The playback controls strip sits below the SVG, inside the host's box.
      return { width, height: Math.max(hostHeight - playback.stripHeight(candidate), 100) };
    }

    // Auto-height host: pick our own budget.
    const budgetWidth = typeof candidate?.width === 'number' ? candidate.width : width;
    return { width, height: Math.round(budgetWidth * 0.625) };
  }

  /** Compile the candidate's concrete spec with its theme, host sample, mode and measurement. */
  function compile(next: Appearance<GeoMapSpec>, sinks: DiagnosticSinks): GeoMapLayout {
    const candidate = next.spec;
    const { width, height } = getContainerDimensions(candidate);

    const compileOpts: CompileOptions = {
      width,
      height,
      ...next.compile,
      onWarn: sinks.onWarn,
      onDiagnostic: sinks.onDiagnostic,
      watermark: options?.watermark,
      // The aspect-ratio budget grows around wrapped titles and sources. With
      // an authored height, let the engine resolve the spec's chrome layout.
      chromeLayout:
        typeof candidate?.height === 'number'
          ? undefined
          : isAutoHeight === true
            ? 'grow'
            : 'subtract',
    };

    return playback.isPlaybackSpec(candidate)
      ? playback.compile(candidate, compileOpts)
      : compileGeoMap(candidate, compileOpts);
  }

  // ---------------------------------------------------------------------------
  // Tooltip and interaction wiring
  // ---------------------------------------------------------------------------

  /**
   * Show `content()` at the pointer, and keep showing the hovered mark's current content
   * there as playback moves the period.
   */
  function showTooltipAt(content: () => TooltipContent | undefined, event: MouseEvent): void {
    const rect = container.getBoundingClientRect();
    const scale = layoutScale(container);
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    tooltipAnchor = { x: x / scale.x, y: y / scale.y };
    refreshHoveredTooltip = () => {
      const shown = content();
      if (shown && tooltipManager && options?.tooltip !== false) tooltipManager.show(shown, x, y);
    };
    refreshHoveredTooltip();
  }

  function hideTooltip(): void {
    cleanupRestoredLineMove?.();
    refreshHoveredTooltip = null;
    tooltipAnchor = null;
    hoveredPoint = null;
    hoveredLine = null;
    tooltipManager?.hide();
  }

  function notifyMarkHover(event: GeoMapMarkEvent | null): void {
    if (!suppressHoverEvents && typeof options?.onMarkHover === 'function') {
      options.onMarkHover(event);
    }
  }

  function notifyMarkClick(event: GeoMapMarkEvent): void {
    if (typeof options?.onMarkClick === 'function') options.onMarkClick(event);
  }

  /** Rebuilding a line's hover should not call back into a consumer's update. */
  function rebuildHoverSilently(restoringLine: boolean, rebuild: () => void): void {
    const previous = suppressHoverEvents;
    suppressHoverEvents = previous || restoringLine;
    try {
      rebuild();
    } finally {
      suppressHoverEvents = previous;
    }
  }

  /** The hovered mark, its view and its tooltip anchor. */
  function captureHoveredMark() {
    if (!svgElement || !tooltipAnchor) return null;
    const feature = svgElement.querySelector('.oc-map-feature--hover');
    const hovered = hoveredLine?.element ?? feature ?? hoveredPoint;
    if (!hovered || !svgElement.contains(hovered)) return null;
    const selector = hoveredLine ? '.oc-map-line' : feature ? '.oc-map-feature' : '.oc-map-point';
    const keyAttribute = hoveredLine
      ? 'data-line-key'
      : feature
        ? 'data-feature-id'
        : 'data-point-key';
    const key = hovered.getAttribute(keyAttribute);
    if (key === null) return null;
    const viewId = hovered.closest('[data-geo-view-id]')?.getAttribute('data-geo-view-id') ?? null;
    const line = hoveredLine && {
      pointer: hoveredLine.pointer,
      tooltipVisible:
        container.querySelector<HTMLElement>(':scope > .oc-tooltip')?.style.display === 'block',
    };
    return { selector, keyAttribute, key, viewId, anchor: tooltipAnchor, line };
  }

  /** Converts a captured tooltip anchor back to viewport coordinates after rendering. */
  function pointerPosition(anchor: { x: number; y: number }) {
    const rect = container.getBoundingClientRect();
    const scale = layoutScale(container);
    return { clientX: anchor.x * scale.x + rect.left, clientY: anchor.y * scale.y + rect.top };
  }

  /** Re-enter the captured mark on the new SVG so hover, tooltip and its leave handler return together. */
  function restoreHoveredMark(hovered: NonNullable<ReturnType<typeof captureHoveredMark>>): void {
    if (!svgElement) return;
    const next = [...svgElement.querySelectorAll(hovered.selector)].find(
      (el) =>
        el.getAttribute(hovered.keyAttribute) === hovered.key &&
        (el.closest('[data-geo-view-id]')?.getAttribute('data-geo-view-id') ?? null) ===
          hovered.viewId,
    );
    next?.dispatchEvent(new MouseEvent('mouseenter', pointerPosition(hovered.anchor)));
  }

  function wireTooltipAndInteraction(svg: SVGSVGElement, layout: GeoMapLayout): () => void {
    const cleanups: Array<() => void> = [];
    const navigation: NavigableMark[] = [];
    let activeLeave: (() => void) | null = null;

    const featuresById = new Map<string, (typeof layout.features)[number]>();
    for (const f of layout.features) {
      const key = String(f.id);
      if (!featuresById.has(key)) featuresById.set(key, f);
    }

    const featureElements = svg.querySelectorAll('.oc-map-feature');
    for (const el of featureElements) {
      const featureId = el.getAttribute('data-feature-id');
      if (!featureId) continue;

      const tooltipContent = () => layout.tooltipDescriptors.get(featureId);
      const viewId = el.closest('[data-geo-view-id]')?.getAttribute('data-geo-view-id');
      const scoped = currentLayout.views?.find((view) => view.viewId === viewId);
      const feature = scoped
        ? scoped.features.find((feature) => String(feature.id) === featureId)
        : featuresById.get(featureId);
      const scope = currentLayout.views && viewId ? { viewId } : {};

      const handleMouseEnter = (e: Event) => {
        // Raising re-appends the node, which makes the browser fire another
        // mouseenter on it. Restoring and raising again on that re-entry moved
        // the node on every pointer event, so presses landed on the group and
        // no click was ever dispatched (#200). Only the tooltip follows.
        if (activeLeave === handleMouseLeave) {
          showTooltipAt(tooltipContent, e as MouseEvent);
          return;
        }
        activeLeave?.();
        activeLeave = handleMouseLeave;
        const mouseEvent = e as MouseEvent;
        (el as SVGElement & ElementCSSInlineStyle).style.setProperty('cursor', 'pointer');
        // Raising a parent region would hide its districts and steal their
        // pointer events. Keep the outline in place for nested geography.
        const parent = feature?.bounds;
        const containsRegion =
          parent &&
          (scoped?.features ?? layout.features).some(
            ({ bounds }) =>
              bounds !== parent &&
              bounds.x >= parent.x &&
              bounds.y >= parent.y &&
              bounds.x + bounds.width <= parent.x + parent.width &&
              bounds.y + bounds.height <= parent.y + parent.height,
          );
        if (document.activeElement !== el && !containsRegion) raiseMark(el, svg, '.oc-map-feature');
        el.classList.add('oc-map-feature--hover');
        showTooltipAt(tooltipContent, mouseEvent);
        if (feature) {
          notifyMarkHover({
            kind: 'feature',
            ...scope,
            id: feature.id,
            name: feature.name,
            data: feature.data,
          });
        }
      };

      const handleMouseMove = (e: Event) => {
        showTooltipAt(tooltipContent, e as MouseEvent);
      };

      const handleMouseLeave = () => {
        if (activeLeave !== handleMouseLeave) return;
        activeLeave = null;
        (el as SVGElement & ElementCSSInlineStyle).style.removeProperty('cursor');
        el.classList.remove('oc-map-feature--hover');
        restoreMarkOrder(el, '.oc-map-feature');
        hideTooltip();
        notifyMarkHover(null);
      };

      const handleClick = () => {
        if (feature) {
          notifyMarkClick({
            kind: 'feature',
            ...scope,
            id: feature.id,
            name: feature.name,
            data: feature.data,
          });
        }
      };

      navigation.push({
        element: el,
        key: viewId ? `view:${viewId}:feature:${featureId}` : `feature:${featureId}`,
        enter: handleMouseEnter,
        leave: handleMouseLeave,
        activate: handleClick,
      });
      el.addEventListener('mouseenter', handleMouseEnter);
      el.addEventListener('mousemove', handleMouseMove);
      el.addEventListener('mouseleave', handleMouseLeave);
      el.addEventListener('click', handleClick);

      cleanups.push(() => {
        el.removeEventListener('mouseenter', handleMouseEnter);
        el.removeEventListener('mousemove', handleMouseMove);
        el.removeEventListener('mouseleave', handleMouseLeave);
        el.removeEventListener('click', handleClick);
      });
    }

    // Legend-bin hover: the one place dim-the-rest earns its keep on a map.
    // Hovering a swatch is a deliberate "show me this class" gesture, unlike a
    // pointer crossing features, where dimming 3000 paths per move is a
    // repaint storm and a visible pulse.
    const featuresGroup = svg.querySelector('.oc-map-features');
    if (featuresGroup) {
      for (const bin of svg.querySelectorAll('.oc-legend-bin[data-bin-index]')) {
        const index = bin.getAttribute('data-bin-index');
        if (index === null) continue;
        const enter = () => featuresGroup.setAttribute('data-hover', index);
        const leave = () => featuresGroup.removeAttribute('data-hover');
        bin.addEventListener('mouseenter', enter);
        bin.addEventListener('mouseleave', leave);
        cleanups.push(() => {
          bin.removeEventListener('mouseenter', enter);
          bin.removeEventListener('mouseleave', leave);
          featuresGroup.removeAttribute('data-hover');
        });
      }
    }

    cleanups.push(
      wireLineInteractions(svg, layout, {
        showTooltipAt,
        hideTooltip,
        getActiveLeave: () => activeLeave,
        setActiveLeave: (leave) => {
          activeLeave = leave;
        },
        setHoveredLine: (element, pointer) => {
          hoveredLine = { element, pointer };
        },
        raise: (line) => raiseMark(line, svg, '.oc-map-line'),
        restoreOrder: (line) => restoreMarkOrder(line, '.oc-map-line'),
        onMarkHover: notifyMarkHover,
        onMarkClick: notifyMarkClick,
        navigation,
      }),
    );

    // Wire point interactions
    const pointMarksByKey = new Map(layout.pointMarks.map((p) => [p.key, p]));
    const pointElements = svg.querySelectorAll('.oc-map-point');
    for (const el of pointElements) {
      const pointKey = el.getAttribute('data-point-key');
      if (!pointKey) continue;

      const tooltipContent = () => layout.tooltipDescriptors.get(`point:${pointKey}`);
      const viewId = el.closest('[data-geo-view-id]')?.getAttribute('data-geo-view-id');
      const scoped = currentLayout.views?.find((view) => view.viewId === viewId);
      const pointMark = scoped
        ? scoped.pointMarks.find((point) => point.key === pointKey)
        : pointMarksByKey.get(pointKey);
      const scope = currentLayout.views && viewId ? { viewId } : {};

      const handlePointMouseEnter = (e: Event) => {
        activeLeave?.();
        activeLeave = handlePointMouseLeave;
        hoveredPoint = el;
        const mouseEvent = e as MouseEvent;
        (el as SVGElement & ElementCSSInlineStyle).style.setProperty('cursor', 'pointer');
        (el as SVGElement & ElementCSSInlineStyle).style.setProperty('filter', 'brightness(1.15)');
        showTooltipAt(tooltipContent, mouseEvent);
        if (pointMark) {
          notifyMarkHover({
            kind: 'point',
            ...scope,
            id: pointKey,
            data: pointMark.data,
          });
        }
      };

      const handlePointMouseMove = (e: Event) => {
        showTooltipAt(tooltipContent, e as MouseEvent);
      };

      const handlePointMouseLeave = () => {
        if (activeLeave !== handlePointMouseLeave) return;
        activeLeave = null;
        (el as SVGElement & ElementCSSInlineStyle).style.removeProperty('cursor');
        (el as SVGElement & ElementCSSInlineStyle).style.removeProperty('filter');
        hideTooltip();
        notifyMarkHover(null);
      };

      const handlePointClick = () => {
        if (pointMark) {
          notifyMarkClick({
            kind: 'point',
            ...scope,
            id: pointKey,
            data: pointMark.data,
          });
        }
      };

      navigation.push({
        element: el,
        key: viewId ? `view:${viewId}:point:${pointKey}` : `point:${pointKey}`,
        enter: handlePointMouseEnter,
        leave: handlePointMouseLeave,
        activate: handlePointClick,
      });
      el.addEventListener('mouseenter', handlePointMouseEnter);
      el.addEventListener('mousemove', handlePointMouseMove);
      el.addEventListener('mouseleave', handlePointMouseLeave);
      el.addEventListener('click', handlePointClick);

      cleanups.push(() => {
        el.removeEventListener('mouseenter', handlePointMouseEnter);
        el.removeEventListener('mousemove', handlePointMouseMove);
        el.removeEventListener('mouseleave', handlePointMouseLeave);
        el.removeEventListener('click', handlePointClick);
      });
    }

    cleanups.push(wireMarkNavigation(navigation));
    return () => {
      activeLeave?.();
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }

  // ---------------------------------------------------------------------------
  // Camera helpers
  // ---------------------------------------------------------------------------

  function resolveCamera(): Camera {
    if (currentFocusIds && currentFocusIds.length > 0) {
      // Prefer the compiled focus target (carries the spec-declared padding)
      // over recomputing with the default padding of 16.
      const lf = currentLayout.focus;
      if (lf && lf.ids.length === currentFocusIds.length) {
        const lfSet = new Set(lf.ids.map(String));
        if (currentFocusIds.every((id) => lfSet.has(String(id)))) {
          return cameraForTarget(currentLayout, lf.target);
        }
      }
      const target = focusTargetForFeatures(currentLayout, currentFocusIds);
      return cameraForTarget(currentLayout, target);
    }
    return cameraForTarget(currentLayout, null);
  }

  /** The one place the live camera changes after mount. */
  function commitCamera(cam: Camera): void {
    currentCamera = cam;
    if (currentLayout.views && viewCameras.has('root')) viewCameras.seed('root', cam);
    if (svgElement) applyMapCamera(svgElement, cam, currentLayout);
    if (svgElement && currentLayout.views) {
      const root = currentLayout.views.find((view) => view.viewId === 'root');
      if (root) {
        const scene = findGeoViewScene(svgElement, 'root');
        if (scene) {
          applyGeoDetailVisibility(scene, cam.k);
          const accepted = viewOverlays.get('root'),
            frame = geoViewMapLayout(currentLayout, root);
          if (accepted)
            renderGeoLabelOverlay(
              scene,
              frame,
              projectAcceptedGeoOverlay(
                accepted.overlay,
                accepted.affine,
                mapLabelAffine(cam, frame),
                frame,
              ),
            );
        }
      }
    }
    if (graphicElement && !currentLayout.views && acceptedOverlay && currentLayout.labels) {
      renderMapLabels(
        graphicElement,
        currentLayout,
        projectAcceptedGeoOverlay(
          acceptedOverlay,
          acceptedAffine,
          mapLabelAffine(cam, currentLayout),
          currentLayout,
        ),
      );
    }
    scheduleLabelSettle();
    zoomController?.onCamera();
    emitReader('camera');
    if (currentLayout.views) options?.onCameraChange?.({ ...cam }, { viewId: 'root' });
    else options?.onCameraChange?.({ ...cam });
  }

  function cancelCameraTween(): void {
    if (cameraTween) {
      cameraTween.cancel();
      cameraTween = null;
    }
  }

  function animateCamera(target: Camera, duration: number): void {
    if (cameraTween) cameraTween.cancel();
    cameraTween = animateMapCamera(currentCamera, target, duration, commitCamera, () => {
      cameraTween = null;
      settleLabels();
    });
  }

  function driveCamera(cam: Camera, duration: number): void {
    if (!Number.isFinite(duration) || duration <= 0 || prefersReducedMotion()) {
      cancelCameraTween();
      commitCamera(cam);
    } else {
      animateCamera(cam, duration);
    }
  }

  function resetCamera(duration: number): void {
    currentFocusIds = null;
    const cam = cameraForTarget(currentLayout, null);
    driveCamera(cam, duration);
    applyFocusDim(null);
    updateA11yLive(null);
  }

  /**
   * Keep a free (non-focus) camera on the same part of the map when the map
   * frame changes size: camera units are map-frame pixels, so they scale with
   * the frame.
   */
  function rescaleFreeCamera(prev: { width: number; height: number }): void {
    const next = currentLayout.mapSize;
    if (!prev.width || !prev.height || (prev.width === next.width && prev.height === next.height)) {
      return;
    }
    const scaled = {
      cx: (currentCamera.cx * next.width) / prev.width,
      cy: (currentCamera.cy * next.height) / prev.height,
      k: currentCamera.k,
    };
    const zoom = resolveMapZoom(currentSpec.geo?.zoom);
    currentCamera = zoom ? clampMapCamera(scaled, next, zoom.maxZoom) : scaled;
  }

  function syncZoomController(restoreFocus: boolean): void {
    const zoom = resolveMapZoom(currentSpec.geo?.zoom);
    if (!zoom && !zoomController) return;
    if (!zoomController) {
      zoomController = createMapZoomController({
        container,
        getSvg: () => svgElement,
        getScene: () => (svgElement ? findGeoViewScene(svgElement, 'root') : null),
        getLayout: () => {
          const root = currentLayout.views?.find((view) => view.viewId === 'root');
          return root ? geoViewMapLayout(currentLayout, root) : currentLayout;
        },
        getConfig: () => resolveMapZoom(currentSpec.geo?.zoom),
        getCamera: () => ({ ...currentCamera }),
        setCamera(cam) {
          // A reader gesture takes the camera off any focus target, so a
          // resize keeps their view instead of snapping back to the focus.
          cancelCameraTween();
          currentFocusIds = null;
          commitCamera(cam);
        },
        animateCamera(cam) {
          currentFocusIds = null;
          driveCamera(cam, USER_ZOOM_MS);
        },
        reset: () => resetCamera(USER_ZOOM_MS),
        hideTooltip,
        onGestureStart() {
          labelGesture = true;
          emitReader('gesture-start');
          cancelLabelSettle();
        },
        onGestureEnd() {
          labelGesture = false;
          emitReader('gesture-end');
          scheduleLabelSettle();
        },
      });
    }
    zoomController.onRender(restoreFocus);
  }

  function updateA11yLive(ids: Array<string | number> | null): void {
    let liveEl = container.querySelector('.oc-map-live') as HTMLElement | null;
    if (!liveEl) {
      liveEl = document.createElement('div');
      liveEl.className = 'oc-map-live oc-sr-only';
      liveEl.setAttribute('aria-live', 'polite');
      container.appendChild(liveEl);
    }
    if (!ids || ids.length === 0) {
      liveEl.textContent = 'Showing full map';
      return;
    }
    const names = ids.map((id) => {
      const f = currentLayout.features.find((feat) => String(feat.id) === String(id));
      return f?.name ?? String(id);
    });
    liveEl.textContent = `Zoomed to ${names.join(', ')}`;
  }

  function applyFocusDim(ids: Array<string | number> | null, target = svgElement): void {
    if (!target) return;
    // Crossfade underlays carry their feature's id, so they dim with it.
    const features = (findGeoViewScene(target, 'root') ?? target).querySelectorAll(
      `.oc-map-feature, .${FEATURE_UNDERLAY_CLASS}`,
    );
    if (!ids || ids.length === 0) {
      for (const el of features) {
        (el as SVGElement & ElementCSSInlineStyle).style.removeProperty('opacity');
      }
      return;
    }
    const focusSet = new Set(ids.map(String));
    for (const el of features) {
      const fid = el.getAttribute('data-feature-id');
      (el as SVGElement & ElementCSSInlineStyle).style.setProperty(
        'opacity',
        fid && focusSet.has(fid) ? '1' : String(FOCUS_DIM_OPACITY),
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Render + update
  // ---------------------------------------------------------------------------

  const watchFonts = createFontWatch(
    container,
    () => !destroyed,
    () => {
      fontsReloadPending = true;
      resize();
    },
  );

  function render(
    suppressEntrance = false,
    hovered = hoveredLine ? captureHoveredMark() : null,
  ): void {
    const focusedMark = scopeLineFocusKey(captureMarkFocus(svgElement), !!currentLayout.views);
    const active = container.ownerDocument.activeElement;
    const focusedPlayback =
      active instanceof HTMLElement &&
      container.contains(active) &&
      active.closest('.oc-playback-controls')
        ? active.localName
        : undefined;
    hideTooltip();
    // Cancel the running entrance; one still waiting to be seen re-arms.
    const wasWaiting = entrance.reset();
    if (fillTransitionHandle) {
      fillTransitionHandle.cancel();
      fillTransitionHandle = null;
    }
    const animate = entrance.claim(
      layoutHasContent(currentLayout),
      !!currentLayout.animation?.enter &&
        !playback.isPlaybackSpec(currentSpec) &&
        (!suppressEntrance || wasWaiting),
    );

    // Render new SVG before removing old to avoid a paint gap
    const oldSvg = svgElement;
    const oldSvgHadFocus = !!oldSvg && document.activeElement === oldSvg;
    viewCameras.update(currentLayout.views ?? []);
    for (const id of viewOverlays.keys()) if (!viewCameras.has(id)) viewOverlays.delete(id);
    const { svg: newSvg, graphic } = renderMapGraphic(currentLayout, {
      context: createRenderContext({ ids: pageIdScope, navigable: true }),
      animate,
    });
    // Keep authored dimensions in CSS pixels as well as in the viewBox.
    if (typeof currentSpec.width === 'number') newSvg.style.width = `${currentLayout.width}px`;
    if (typeof currentSpec.height === 'number') newSvg.style.height = `${currentLayout.height}px`;

    if (oldSvg) {
      if (cleanupTooltipEvents) {
        const cleanup = cleanupTooltipEvents;
        cleanupTooltipEvents = null;
        rebuildHoverSilently(!!hovered?.line, cleanup);
      }
      container.replaceChild(newSvg, oldSvg);
    } else {
      container.appendChild(newSvg);
    }
    svgElement = newSvg;
    graphicElement = graphic;
    playback.render({
      svg: newSvg,
      layout: currentLayout,
      spec: currentSpec,
      darkMode: look.committed.darkMode,
    });
    mapHostHeight.rendered(currentLayout.height, playback.stripHeight(currentSpec));
    const labelDesc = graphic.querySelector('desc[data-geo-label-inventory]');
    if (labelDesc) {
      graphic.removeAttribute('aria-describedby');
      labelDesc.remove();
    }

    if (focusedPlayback)
      container
        .querySelector<HTMLElement>(`.oc-playback-controls ${focusedPlayback}`)
        ?.focus({ preventScroll: true });

    // Wire interactions
    if (readerOwned) setLineHitTesting(newSvg, false);
    else cleanupTooltipEvents = wireTooltipAndInteraction(newSvg, currentLayout);

    // Setup tooltips if enabled
    if (options?.tooltip !== false) {
      if (!tooltipManager) {
        tooltipManager = createTooltipManager(container);
      }
    }

    renderGen += 1;
    container.dataset.ocRenderGen = String(renderGen);

    if (fontsReloadPending) {
      fontsReloadPending = false;
      container.dataset.ocFontsState = 'ready';
    }

    // On first render, initialize the camera so subsequent tweens start
    // from the correct position (not the {0,0,1} default).
    if (isFirstRender) {
      if (currentLayout.focus) {
        const target = currentLayout.focus.target;
        currentFocusIds = [...currentLayout.focus.ids];
        currentCamera = cameraForTarget(currentLayout, target);
        if (!animate) applyFocusDim(currentFocusIds);
      } else {
        currentCamera = cameraForTarget(currentLayout, null);
      }
    }
    isFirstRender = false;
    // Initialize the new camera group even at full view so dense outlines can
    // defer subsequent zoom ticks.
    applyMapCamera(newSvg, currentCamera, currentLayout);

    // Armed after the focus block so onSettled sees the focus ids even when it
    // fires synchronously (reduced motion). The entrance holds paused until
    // the map scrolls into view; the deferred focus dim lands when it settles.
    if (animate && currentLayout.animation?.enter) {
      entrance.arm({
        container,
        root: newSvg,
        trigger: currentLayout.animation.enter.trigger,
        onSettled: () => {
          clearLineEntrance(newSvg);
          if (currentFocusIds && currentFocusIds.length > 0) applyFocusDim(currentFocusIds);
        },
      });
    }
    if (currentLayout.views) {
      viewCameras.seed('root', currentCamera);
      for (const view of currentLayout.views) {
        const scene = findGeoViewScene(newSvg, view.viewId);
        if (scene) {
          const camera = view.viewId === 'root' ? currentCamera : viewCameras.get(view.viewId);
          applyMapCamera(scene, camera, geoViewMapLayout(currentLayout, view));
          applyGeoDetailVisibility(scene, camera.k);
        }
      }
    }

    syncZoomController(oldSvgHadFocus);
    syncInsetZoomControllers();
    let restored = false;
    rebuildHoverSilently(!!hovered?.line, () => {
      if (!svgElement) return;
      restoreMarkFocus(svgElement, focusedMark);
      if (!hovered) return;
      if (hovered.line) {
        const { key, viewId, anchor, line } = hovered;
        restored = restoreLineHover(
          svgElement,
          { key, viewId, anchor, ...line },
          {
            pointerPosition,
            isHovered: (element) => hoveredLine?.element === element,
            setPointerCleanup: (cleanup) => {
              cleanupRestoredLineMove = cleanup;
            },
            dismissTooltip: () => {
              refreshHoveredTooltip = null;
              tooltipManager?.hide();
            },
          },
        );
      } else {
        restoreHoveredMark(hovered);
      }
    });
    settleLabels();
    emitReader('layout');
    watchFonts(layoutFontFamilies(look.committed.family, currentLayout.chrome));
    if (hovered?.line && !restored) notifyMarkHover(null);
  }

  function update(newSpec: GeoMapSpec, updateOptions?: AppearanceUpdate): void {
    if (destroyed) return;
    // Compile before adopting an edit: a rejected spec or appearance must leave
    // the last valid view, its interactions, and future resize/export calls intact.
    const next = look.prepare(
      newSpec,
      appearanceOptions(updateOptions?.appearance, look.committed.options),
    );
    const nextLayout = look.attempt((sinks) => compile(next, sinks));
    currentSpec = newSpec;
    look.commit(next);
    container.classList.toggle('oc-dark', next.darkMode);

    // Capture the drawn features, points and flows before render settles any
    // in-flight tween. The new layout controls whether the next tween runs.
    const reducedMotion = prefersReducedMotion();
    const canAnimate =
      !entrance.playing && !entrance.waiting && !reducedMotion && !playback.isPlaybackSpec(newSpec);
    const prevPaint = canAnimate ? captureMapSnapshot(svgElement) : null;
    const prevLayout = currentLayout;

    // Remember previous focus to detect changes. The signature includes the
    // target rect, not just ids+padding, so a points-focus ({ points: true },
    // which resolves to empty ids) still re-fits the camera when the fitted
    // cluster moves between steps.
    const nextFocus = nextLayout.focus;
    const focusChanged =
      focusSignature(nextFocus) !== focusSignature(currentLayout.focus) ||
      (nextFocus && nextLayout.maxZoom !== currentLayout.maxZoom);
    const focusCamera = focusChanged ? cameraForTarget(nextLayout, nextFocus?.target) : null;
    const focusIds = nextFocus ? [...nextFocus.ids] : null;
    const prevMapSize = currentLayout.mapSize;

    currentLayout = nextLayout;
    if (!currentFocusIds) rescaleFreeCamera(prevMapSize);
    if (focusCamera && reducedMotion) {
      // Paint the replacement SVG at the snapped focus zoom on its first frame.
      currentFocusIds = focusIds;
      currentCamera = focusCamera;
    }
    // An update while the entrance waits to be seen re-arms it on the new
    // data; one while it plays snaps.
    render();

    // Run the update tween if the *new* layout enables update animation, and
    // the render didn't arm an entrance (a map mounted before its data).
    if (
      canAnimate &&
      !entrance.waiting &&
      !entrance.playing &&
      prevPaint &&
      (prevPaint.fills.size > 0 ||
        prevPaint.points.size > 0 ||
        hasLineMarks(prevLayout) ||
        hasLineMarks(currentLayout)) &&
      svgElement &&
      currentLayout.animation?.update
    ) {
      const update = currentLayout.animation.update;
      fillTransitionHandle = runMapFillTransition(
        svgElement,
        prevPaint,
        {
          update,
          exit: currentLayout.animation.exit,
          maxMarks: update.maxMarks,
        },
        { prevLayout, nextLayout: currentLayout },
      );
    }

    if (focusCamera) {
      currentFocusIds = focusIds;
      // Allow more time for a world-to-city move than a nearby pan.
      const ratio = focusCamera.k / currentCamera.k;
      const duration = Math.max(storyMotion.camera, Math.abs(Math.log2(ratio)) * 150);
      driveCamera(focusCamera, reducedMotion ? 0 : duration);
      applyFocusDim(currentFocusIds);
    }
    look.rebind();
    look.report(currentLayout, true);
  }

  function resize(): void {
    if (destroyed) return;
    // If the entrance is playing, queue the resize for after it settles
    if (!entrance.admitResize()) return;
    reflow(look.prepare(currentSpec));
  }

  /**
   * Lay out `next` at the current size and redraw, keeping the camera, focus and playback.
   * A restyle also keeps the hovered mark and never replays a completed entrance. A rejected
   * candidate leaves the committed view and appearance in place.
   */
  function reflow(next: Appearance<GeoMapSpec>, restyle = false): void {
    const hovered = restyle ? captureHoveredMark() : undefined;
    const nextLayout = look.attempt((sinks) => compile(next, sinks));
    look.commit(next);
    container.classList.toggle('oc-dark', next.darkMode);

    // The initial ResizeObserver delivery can arrive after the first update.
    // Keep the flight if its viewport and destination still match.
    const prev = currentLayout;
    currentLayout = nextLayout;
    if (
      !cameraTween ||
      prev.mapSize.width !== currentLayout.mapSize.width ||
      prev.mapSize.height !== currentLayout.mapSize.height ||
      focusSignature(prev.focus) !== focusSignature(currentLayout.focus)
    ) {
      const target = cameraTween?.target;
      cancelCameraTween();
      // A return to full view has no feature IDs. Finish at its destination
      // instead of treating a frame halfway through the zoom as a reader pan.
      if (
        target?.k === 1 &&
        target.cx === prev.mapSize.width / 2 &&
        target.cy === prev.mapSize.height / 2
      ) {
        currentCamera = cameraForTarget(currentLayout, null);
      } else if (!currentFocusIds) {
        rescaleFreeCamera(prev.mapSize);
      } else if (currentFocusIds.length > 0) {
        currentCamera = resolveCamera();
      } else if (currentLayout.focus) {
        currentCamera = cameraForTarget(currentLayout, currentLayout.focus.target);
      }
    }
    render(restyle, hovered);
    applyFocusDim(currentFocusIds);
    zoomController?.onCamera();
    if (currentLayout.views) {
      viewCameras.seed('root', currentCamera);
      const root = svgElement && findGeoViewScene(svgElement, 'root');
      if (root) applyGeoDetailVisibility(root, currentCamera.k);
    }
    settleLabels();
    emitReader('camera');
    look.report(currentLayout);
  }

  /** Restyle from an explicit or observed appearance change, then track the host again. */
  function restyle(next: Appearance<GeoMapSpec>, rebind: boolean): void {
    if (destroyed) return;
    if (
      next.options === look.committed.options &&
      next.faces !== look.committed.faces &&
      !entrance.admitResize()
    )
      return;
    reflow(next, true);
    if (rebind) look.rebind();
  }

  // ---------------------------------------------------------------------------
  // Export
  // ---------------------------------------------------------------------------

  function exportChart(
    format: 'svg' | 'svg-with-fonts' | 'png' | 'jpg' | 'webp' | 'gif',
    options_?: LossyExportOptions | SVGExportOptions | GIFExportOptions,
  ): string | Promise<Blob> | Promise<string> {
    assertExportRequest(format, svgElement);
    assertStaticPaintResolved(look.committed.unresolved);
    const playbackGIF =
      format === 'gif' &&
      playback.exportGIF(svgElement, currentLayout.theme, options_ as GIFExportOptions | undefined);
    if (playbackGIF) return playbackGIF;

    // Export settled geometry, independent of transient hover and animation.
    // Only the GIF keeps the entrance stamps its frame sampler reads; it drops
    // `oc-animate` so nothing plays on the detached copy.
    const animate = format === 'gif';
    const { svg: terminalSvg, graphic } = renderMapGraphic(currentLayout, {
      context: createRenderContext({ ids: pageIdScope }),
      animate,
    });
    if (animate) cancelAnimations(terminalSvg);
    // A time map exports the frame on screen.
    playback.drawFrame(terminalSvg);
    if (currentLayout.views) {
      const overlays = new Map<string, GeoLabelOverlay>();
      const inventory: NonNullable<GeoMapLayout['labels']>['initialOverlay']['inventory'] = [];
      for (const view of currentLayout.views) {
        const scene = findGeoViewScene(terminalSvg, view.viewId);
        if (!scene) continue;
        const frame = geoViewMapLayout(currentLayout, view);
        const camera = view.viewId === 'root' ? currentCamera : viewCameras.get(view.viewId);
        applyMapCamera(scene, camera, frame);
        applyGeoDetailVisibility(scene, camera.k);
        const overlay = resolveMapLabelOverlay(frame, camera);
        if (overlay) {
          renderGeoLabelOverlay(scene, frame, { ...overlay, notes: [] });
          overlays.set(view.viewId, overlay);
          inventory.push(...overlay.inventory);
        }
      }
      renderGeoViewNotes(graphic, currentLayout, overlays);
      describeGeoLabelInventory(graphic, {
        labels: [],
        leaders: [],
        markers: [],
        notes: [],
        inventory: mergeGeoLabelInventory(inventory),
      });
    } else {
      applyMapCamera(terminalSvg, currentCamera, currentLayout);
      const exportOverlay = resolveMapLabelOverlay(currentLayout, currentCamera);
      if (exportOverlay) {
        renderGeoLabelOverlay(graphic, currentLayout, exportOverlay);
        describeGeoLabelInventory(graphic, exportOverlay);
      }
      const clip = svgElement.querySelector('.oc-map-group')?.getAttribute('clip-path');
      if (clip) {
        const clipId = clip.slice(5, -1);
        ensureMapClip(terminalSvg, currentLayout, clipId);
        terminalSvg.querySelector('.oc-map-group')?.setAttribute('clip-path', clip);
      }
    }
    applyFocusDim(currentFocusIds, terminalSvg);
    if (animate) {
      // The fill reveal fades each feature to its resting opacity. The live
      // focus may differ from the spec's, so take the rest from the dim just
      // applied rather than the renderer's stamp.
      for (const el of terminalSvg.querySelectorAll<SVGElement>('.oc-map-feature')) {
        const rest = el.style.getPropertyValue('opacity');
        if (rest) el.style.setProperty('--oc-feature-target-opacity', rest);
        else el.style.removeProperty('--oc-feature-target-opacity');
      }
    }
    return exportSettled(format, svgElement, terminalSvg, currentLayout, options_);
  }

  // ---------------------------------------------------------------------------
  // Destroy
  // ---------------------------------------------------------------------------

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    emitReader('destroy');
    look.dispose();
    unregisterReader?.();
    readerListeners.clear();
    cancelLabelSettle();
    viewCameras.destroy();
    for (const controller of insetZoomControllers.values()) controller.destroy();
    insetZoomControllers.clear();
    labelInventory.destroy();

    // Cancel the running entrance
    entrance.destroy();
    playback.destroy();
    if (fillTransitionHandle) {
      fillTransitionHandle.cancel();
      fillTransitionHandle = null;
    }
    cancelCameraTween();
    if (zoomController) {
      zoomController.destroy();
      zoomController = null;
    }

    // Clean up events
    if (cleanupTooltipEvents) {
      cleanupTooltipEvents();
      cleanupTooltipEvents = null;
    }

    // Remove SVG
    if (svgElement) {
      svgElement.remove();
      svgElement = null;
      graphicElement = null;
    }

    // Remove a11y live region
    const liveEl = container.querySelector('.oc-map-live');
    if (liveEl) liveEl.remove();

    // Unmount tooltip manager
    if (tooltipManager) {
      tooltipManager.destroy();
      tooltipManager = null;
    }

    // Disconnect resize observer
    if (disconnectResize) {
      disconnectResize();
      disconnectResize = null;
    }

    // Remove root classes
    container.classList.remove('oc-map-root', 'oc-dark');
  }

  // ---------------------------------------------------------------------------
  // Initialize
  // ---------------------------------------------------------------------------

  container.classList.toggle('oc-dark', look.committed.darkMode);

  // Initial compile and render (animate on first mount)
  currentLayout = look.attempt((sinks) => compile(look.committed, sinks));
  render();
  look.report(currentLayout);
  // Publisher changes arrive batched per frame, after the document's reads.
  if (!destroyed) look.watch((next) => restyle(next, false));

  // Setup responsive resizing
  if (options?.autoResize !== false) {
    disconnectResize = observeResize(container, () => {
      resize();
    });
  }

  function scopedView(options?: GeoMapCameraOptions, ids?: Array<string | number>) {
    const id = options?.viewId ?? 'root';
    if (id !== 'root' && !viewCameras.has(id))
      throw new Error(
        `Unknown map view "${id}". Available views: root, ${
          currentLayout.views
            ?.filter((v) => v.viewId !== 'root')
            .map((v) => v.viewId)
            .join(', ') ?? ''
        }.`,
      );
    if (currentLayout.views && ids) {
      const matches = currentLayout.views.filter((view) =>
        ids.some((id) => view.features.some((feature) => String(feature.id) === String(id))),
      );
      if (!options?.viewId && matches.length > 1)
        throw new Error(
          `Feature focus is ambiguous across views ${matches.map((view) => view.viewId).join(', ')}. Pass viewId explicitly.`,
        );
      const view = currentLayout.views.find((view) => view.viewId === id)!;
      const missing = ids.filter(
        (id) => !view.features.some((feature) => String(feature.id) === String(id)),
      );
      if (missing.length)
        throw new Error(
          `Features ${missing.join(', ')} are absent from map view "${id}". Available matching views: ${matches.map((view) => view.viewId).join(', ') || 'none'}. Pass viewId explicitly.`,
        );
    }
    return id;
  }
  function driveInset(viewId: string, camera: Camera, duration: number) {
    if (!Number.isFinite(duration) || duration <= 0 || prefersReducedMotion())
      viewCameras.set(viewId, camera);
    else viewCameras.animate(viewId, camera, duration);
  }
  const instance: GeoMapInstance = {
    update,
    setTheme(next: Pick<MountOptions, 'theme' | 'darkMode'>): void {
      if (destroyed) return;
      const options = appearanceOptions(next, look.committed.options);
      restyle(look.prepare(currentSpec, options), true);
    },
    hasEntered: () => entrance.entered,
    refreshTheme(): void {
      if (destroyed) return;
      const next = look.prepare(currentSpec);
      if (sameAppearance(next, look.committed)) look.rebind();
      else restyle(next, true);
    },
    resize,
    export: exportChart,
    setLabelInventory(next) {
      if (!destroyed) labelInventory.setOptions(next);
    },
    destroy,
    get layout(): GeoMapLayout {
      return currentLayout;
    },
    get playback(): PlaybackController | null {
      return playback.controller;
    },
    zoomTo(featureId: string | number | Array<string | number>, opts?: GeoMapCameraOptions): void {
      const ids = Array.isArray(featureId) ? featureId : [featureId];
      const viewId = scopedView(opts, ids);
      if (viewId !== 'root') {
        const view = viewCameras.view(viewId),
          frame = geoViewMapLayout(currentLayout, view);
        const target = focusTargetForFeatures(frame, ids, opts?.padding ?? 16);
        if (target)
          driveInset(viewId, cameraForGeoView(view, target), opts?.duration ?? storyMotion.camera);
        return;
      }
      const target = focusTargetForFeatures(currentLayout, ids, opts?.padding ?? 16);
      if (!target) {
        console.warn(`[openchart] zoomTo: no features found for ids: ${ids.join(', ')}`);
        return;
      }
      currentFocusIds = ids;
      const cam = cameraForTarget(currentLayout, target);
      driveCamera(cam, opts?.duration ?? storyMotion.camera);
      applyFocusDim(ids);
      updateA11yLive(ids);
    },
    panTo(featureId: string | number, opts?: GeoMapCameraOptions): void {
      const viewId = scopedView(opts, [featureId]);
      if (viewId !== 'root') {
        const view = viewCameras.view(viewId),
          frame = geoViewMapLayout(currentLayout, view),
          target = focusTargetForFeatures(frame, [featureId], opts?.padding ?? 16);
        if (target)
          driveInset(
            viewId,
            {
              cx: target.x + target.width / 2,
              cy: target.y + target.height / 2,
              k: viewCameras.get(viewId).k,
            },
            opts?.duration ?? storyMotion.camera,
          );
        return;
      }
      const target = focusTargetForFeatures(currentLayout, [featureId], opts?.padding ?? 16);
      if (!target) {
        console.warn(`[openchart] panTo: no feature found for id: ${featureId}`);
        return;
      }
      const cam: Camera = {
        cx: target.x + target.width / 2,
        cy: target.y + target.height / 2,
        k: currentCamera.k,
      };
      driveCamera(cam, opts?.duration ?? storyMotion.camera);
      updateA11yLive([featureId]);
    },
    fitBounds(
      target?: { x: number; y: number; width: number; height: number; padding?: number },
      opts?: GeoMapCameraOptions,
    ): void {
      const viewId = scopedView(opts);
      if (viewId !== 'root') {
        const view = viewCameras.view(viewId);
        driveInset(
          viewId,
          cameraForGeoView({ ...view, focus: null }, target),
          opts?.duration ?? storyMotion.camera,
        );
        return;
      }
      currentFocusIds = null;
      const cam = cameraForTarget(currentLayout, target ?? null);
      driveCamera(cam, opts?.duration ?? storyMotion.camera);
      applyFocusDim(null);
    },
    resetView(opts?: GeoMapCameraOptions): void {
      const viewId = scopedView(opts);
      if (viewId !== 'root') {
        const view = viewCameras.view(viewId);
        driveInset(
          viewId,
          cameraForGeoView({ ...view, focus: null }),
          opts?.duration ?? storyMotion.camera,
        );
        return;
      }
      resetCamera(opts?.duration ?? storyMotion.camera);
    },
    getCamera(viewId = 'root'): Camera {
      if (viewId !== 'root') return viewCameras.get(viewId);
      return { ...currentCamera };
    },
    getCameras() {
      return { ...viewCameras.snapshots(), root: { ...currentCamera } };
    },
    setCamera(camera: Camera, options?: { viewId?: string }): void {
      if (options?.viewId && options.viewId !== 'root') {
        viewCameras.set(options.viewId, camera);
        return;
      }
      cancelCameraTween();
      currentFocusIds = null;
      commitCamera(camera);
    },
  };
  unregisterReader = registerReaderHost(instance, {
    getSpec: () => currentSpec,
    isEditing: () => false,
    subscribe(listener) {
      readerListeners.add(listener);
      return () => readerListeners.delete(listener);
    },
    suspendNavigation() {
      readerOwned = true;
      if (svgElement) setLineHitTesting(svgElement, false);
      cleanupTooltipEvents?.();
      cleanupTooltipEvents = null;
      hideTooltip();
      return () => {
        readerOwned = false;
        if (!destroyed && svgElement) {
          setLineHitTesting(svgElement, true);
          cleanupTooltipEvents = wireTooltipAndInteraction(svgElement, currentLayout);
        }
      };
    },
  });
  return instance;
}

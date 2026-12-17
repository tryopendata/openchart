import { createRenderContext, type RenderContext } from './render-context';
/**
 * Map camera utilities: zoom, pan, and focus for map visualizations.
 *
 * Reuses the existing camera-math infrastructure from the scrollytelling
 * system. The camera transform is applied as an SVG `transform` attribute
 * on the `[data-oc-map-camera]` group, never as a CSS transform.
 */

import type { GeoMapLayout, GeoMapPointShape, GeoMapZoomConfig } from '@opendata-ai/openchart-core';
import { pointShapeBounds, pointShapePath } from '@opendata-ai/openchart-engine';
import { flowShapeFromPath } from '@opendata-ai/openchart-engine/internal';
import { LINE_CASING_WIDTH } from './map-lines';
import { numAttr } from './motion/element-tween';
import type { Camera, CameraTarget, ViewBoxSize } from './story/camera-math';
import { cameraTransform, FULL_VIEW, fitTarget, interpolateCamera } from './story/camera-math';
import { createTween, easingFns } from './story/tween';

export type { Camera } from './story/camera-math';

/** Resting opacity for features outside the current focus set. */
export const FOCUS_DIM_OPACITY = 0.25;

/** Maximum number of flow outlines to rebuild on consecutive animation frames. */
export const MAX_ANIMATED_FLOW_LINES = 60;

export interface GeoMapCameraOptions {
  /** Explicit camera scope for an authored inset or the root view. */
  viewId?: string;
  /** Transition duration in ms. Nonpositive or nonfinite values snap instantly. Default 600. */
  duration?: number;
  /** Padding in map-local units around the target. Default 16. */
  padding?: number;
}

/**
 * Compute a CameraTarget from the union of feature bounds.
 * Returns null if no matching features found.
 */
export function focusTargetForFeatures(
  layout: GeoMapLayout,
  ids: Array<string | number>,
  padding = 16,
): CameraTarget | null {
  const idSet = new Set(ids.map(String));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;

  for (const f of layout.features) {
    if (idSet.has(String(f.id))) {
      found = true;
      minX = Math.min(minX, f.bounds.x);
      minY = Math.min(minY, f.bounds.y);
      maxX = Math.max(maxX, f.bounds.x + f.bounds.width);
      maxY = Math.max(maxY, f.bounds.y + f.bounds.height);
    }
  }

  if (!found) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY, padding };
}

/**
 * Compute the Camera for a target, fitting against mapSize.
 * Returns the full-view camera if no target provided.
 */
export function cameraForTarget(
  layout: Pick<GeoMapLayout, 'mapSize' | 'maxZoom'>,
  target?: CameraTarget | null,
): Camera {
  const vb = layout.mapSize;
  if (!target) return fitTarget(FULL_VIEW(vb), vb);
  const cam = fitTarget(target, vb);
  const limit = Math.max(40, layout.maxZoom ?? 0);
  return { ...cam, k: Math.max(1, Math.min(limit, cam.k)) };
}

/** On a deep flight, interpolate the edges of the visible rectangle. With a
 * linear pan and exponential zoom, the destination leaves the screen mid-flight.
 * The viewport width is proportional to 1/k, so use that for pan progress. */
function interpolateMapCamera(a: Camera, b: Camera, t: number): Camera {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const camera = interpolateCamera(a, b, t);
  if (Math.max(a.k, b.k) <= 40 || Math.abs(a.k / b.k - 1) < 1e-6) return camera;
  const pan = (1 / camera.k - 1 / a.k) / (1 / b.k - 1 / a.k);
  return { cx: a.cx + (b.cx - a.cx) * pan, cy: a.cy + (b.cy - a.cy) * pan, k: camera.k };
}

/** One owner for the frame loop and its temporary motion-preference listener. */
export function animateMapCamera(
  initial: Camera,
  target: Camera,
  duration: number,
  onFrame: (camera: Camera) => void,
  onComplete: () => void,
) {
  const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const finish = () => {
    if (media?.matches) tween.to(target, { snap: true });
  };
  const detach = () => media?.removeEventListener?.('change', finish);
  const tween = createTween({
    initial,
    lerp: interpolateMapCamera,
    duration,
    ease: easingFns.easeInOutCubic,
    onFrame,
    onComplete() {
      detach();
      onComplete();
    },
  });
  media?.addEventListener?.('change', finish);
  tween.to(target);
  return {
    target,
    cancel() {
      detach();
      tween.cancel();
    },
  };
}

// ---------------------------------------------------------------------------
// Reader zoom/pan math (geo.zoom)
// ---------------------------------------------------------------------------

/** Default zoom ceiling for reader zoom, as a multiple of the full map. */
export const DEFAULT_MAX_ZOOM = 12;

/** Resolved `geo.zoom` config. */
export interface ResolvedMapZoom {
  maxZoom: number;
  controls: boolean;
}

/** Resolve `geo.zoom` to a config, or null when reader zoom is off. */
export function resolveMapZoom(
  zoom: GeoMapZoomConfig | boolean | undefined,
): ResolvedMapZoom | null {
  if (!zoom) return null;
  const cfg = zoom === true ? {} : zoom;
  const max = cfg.maxZoom;
  return {
    maxZoom: typeof max === 'number' && Number.isFinite(max) ? Math.max(1, max) : DEFAULT_MAX_ZOOM,
    controls: cfg.controls !== false,
  };
}

/**
 * Clamp a camera for reader navigation: zoom stays in [1, maxZoom] and the
 * view window (mapSize / k, centered on cx/cy) never leaves the map, so the
 * reader can't pan the map out of its frame. At k = 1 this pins the center.
 */
export function clampMapCamera(camera: Camera, vb: ViewBoxSize, maxZoom: number): Camera {
  const k = Math.min(Math.max(camera.k, 1), Math.max(1, maxZoom));
  const halfW = vb.width / (2 * k);
  const halfH = vb.height / (2 * k);
  return {
    cx: Math.min(Math.max(camera.cx, halfW), vb.width - halfW),
    cy: Math.min(Math.max(camera.cy, halfH), vb.height - halfH),
    k,
  };
}

/**
 * Zoom to `k` keeping the map point under a pivot fixed on screen. The pivot
 * is in map-frame units (0..mapSize, before the camera transform), the same
 * space the cursor lands in. Mirrors graph `ZoomTransform.zoomAt` for the
 * center-based camera: the point under the pivot is c + (s - vb/2) / k.
 */
export function zoomCameraAt(
  camera: Camera,
  vb: ViewBoxSize,
  k: number,
  pivotX: number,
  pivotY: number,
): Camera {
  const ox = pivotX - vb.width / 2;
  const oy = pivotY - vb.height / 2;
  const px = camera.cx + ox / camera.k;
  const py = camera.cy + oy / camera.k;
  return { cx: px - ox / k, cy: py - oy / k, k };
}

/** Pan by a screen delta in map-frame units (drag right moves the map right). */
export function panCamera(camera: Camera, dx: number, dy: number): Camera {
  return { cx: camera.cx - dx / camera.k, cy: camera.cy - dy / camera.k, k: camera.k };
}

/**
 * Multiplicative zoom step for a wheel event, d3-zoom style: exponential so a
 * notch in and a notch out cancel. Trackpad pinch arrives as ctrl + small
 * pixel deltas, which get a boost so a pinch feels as fast as the wheel.
 */
export function wheelZoomFactor(e: Pick<WheelEvent, 'deltaY' | 'deltaMode' | 'ctrlKey'>): number {
  const perUnit = e.deltaMode === 1 ? 0.05 : e.deltaMode === 2 ? 1 : 0.002;
  let exp = -e.deltaY * perUnit;
  if (e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaY) < 50) exp *= 5;
  return 2 ** Math.max(-1, Math.min(1, exp));
}

interface MapPointPathGeometry {
  shape: Exclude<GeoMapPointShape, 'circle'>;
  size: number;
  cx: number;
  cy: number;
  zoom: number;
}

/** Read the unscaled geometry stamped on a map point path. */
export function readMapPointPath(point: Element): MapPointPathGeometry | undefined {
  const shape = point.getAttribute('data-shape');
  if (shape !== 'square' && shape !== 'diamond' && shape !== 'triangle' && shape !== 'spike')
    return undefined;
  const size = numAttr(point, 'data-base-size');
  const cx = numAttr(point, 'data-cx');
  const cy = numAttr(point, 'data-cy');
  if (size === undefined || cx === undefined || cy === undefined) return undefined;
  return { shape, size, cx, cy, zoom: numAttr(point, 'data-point-zoom') ?? 1 };
}

const SPIKE_HALF_BASE = /* @__PURE__ */ (() => pointShapeBounds('spike', 0, 0, 0).width / 2)();

/** Draw an absolute symbol path at its counter-scaled size about the anchor. */
export function mapPointPathAtZoom({ shape, size, cx, cy, zoom }: MapPointPathGeometry): string {
  if (shape !== 'spike' || zoom === 1) return pointShapePath(shape, size / zoom, cx, cy);
  const halfBase = SPIKE_HALF_BASE / zoom;
  return `M${cx} ${cy - size / zoom}L${cx + halfBase} ${cy}H${cx - halfBase}Z`;
}

function counterScalePoints(cameraGroup: Element, zoom: number): void {
  for (const point of cameraGroup.querySelectorAll('.oc-map-point')) {
    const path = readMapPointPath(point);
    if (path) {
      if (path.zoom !== zoom) {
        point.setAttribute('d', mapPointPathAtZoom({ ...path, zoom }));
        if (zoom === 1) point.removeAttribute('data-point-zoom');
        else point.setAttribute('data-point-zoom', String(zoom));
      }
    } else {
      const baseR = numAttr(point, 'data-base-r') ?? 5;
      point.setAttribute('r', String(baseR / zoom));
    }
    const baseStrokeWidth = numAttr(point, 'data-base-stroke-width') ?? 1;
    point.setAttribute('stroke-width', String(baseStrokeWidth / zoom));
    if (zoom === 1) point.removeAttribute('vector-effect');
  }
}

function lineWidthAttr(el: Element, name: string): number | undefined {
  return el.getAttribute(name)?.trim() ? numAttr(el, name) : undefined;
}

const EXIT_FLOW_SELECTOR = '.oc-map-line-exit, .oc-map-line-path.oc-ghost';
const exitOutlines = new WeakMap<Element, (zoom: number) => void>();
const pendingLineZoom = new WeakMap<Element, { zoom: number }>();

/** A fading outline participates in the same camera batch as live flows. */
export function registerLineExitOutline(ghost: Element, draw: (zoom: number) => void): void {
  exitOutlines.set(ghost, draw);
}

/** Keep a tween at the last painted zoom while the camera is skipping outline rebuilds. */
export function lineOutlineZoom(line: Element, cameraZoom: number): number {
  const camera = line.closest('[data-oc-map-camera]');
  return camera && pendingLineZoom.has(camera)
    ? (numAttr(line, 'data-line-zoom') ?? 1)
    : cameraZoom;
}

function counterScaleLineStrokes(cameraGroup: Element, zoom: number): void {
  for (const path of cameraGroup.querySelectorAll('.oc-map-line-hit, .oc-map-line-casing')) {
    if (path.getAttribute('display') === 'none') continue;
    const width = path.classList.contains('oc-map-line-hit')
      ? lineWidthAttr(path, 'data-base-stroke-width')
      : LINE_CASING_WIDTH;
    if (width === undefined || width < 0) continue;
    const stroke = String(width / zoom);
    if (path.getAttribute('stroke-width') !== stroke) path.setAttribute('stroke-width', stroke);
  }
}

function counterScaleLineOutlines(cameraGroup: Element, zoom: number): void {
  for (const layer of cameraGroup.querySelectorAll('.oc-map-lines')) {
    const casings = new Map(
      Array.from(layer.querySelectorAll('.oc-map-line-casing'), (casing) => [
        casing.getAttribute('data-line-key'),
        casing,
      ]),
    );
    for (const line of layer.querySelectorAll('.oc-map-line')) {
      const body = line.querySelector('.oc-map-line-path');
      if (!body) continue;
      const casing = casings.get(line.getAttribute('data-line-key'));
      const centerline = line.querySelector('.oc-map-line-hit')?.getAttribute('d');
      const width = lineWidthAttr(line, 'data-width');
      const startWidth = lineWidthAttr(line, 'data-start-width');
      if (
        !centerline?.trim() ||
        width === undefined ||
        width <= 0 ||
        startWidth === undefined ||
        startWidth < 0
      ) {
        body.setAttribute('display', 'none');
        casing?.setAttribute('display', 'none');
        continue;
      }

      if (body.hasAttribute('display')) {
        body.removeAttribute('display');
        casing?.removeAttribute('display');
      }
      const previousZoom = numAttr(line, 'data-line-zoom') ?? 1;
      if (previousZoom === zoom || line.hasAttribute('data-bundled')) continue;
      // An active tween can blend between map-scaled and screen-sized geometry.
      const counterScale = numAttr(line, 'data-line-counter-scale') ?? 1;
      const { shape } = flowShapeFromPath(centerline, {
        width,
        startWidth,
        arrow: line.hasAttribute('data-arrow'),
        scale: 1 + (zoom - 1) * counterScale,
      });
      body.setAttribute('d', shape);
      casing?.setAttribute('d', shape);
      line.setAttribute('data-line-zoom', String(zoom));
    }
  }
  for (const ghost of cameraGroup.querySelectorAll(EXIT_FLOW_SELECTOR)) {
    exitOutlines.get(ghost)?.(zoom);
  }
}

/** Keep unbundled lines and the casing/hit strokes at a constant screen width. */
export function counterScaleLines(cameraGroup: Element, zoom: number): void {
  if (!Number.isFinite(zoom) || zoom <= 0) return;
  counterScaleLineOutlines(cameraGroup, zoom);
  counterScaleLineStrokes(cameraGroup, zoom);
}

function hasDenseLineOutlines(cameraGroup: Element): boolean {
  let count = cameraGroup.querySelectorAll(
    '.oc-map-line:not([data-bundled]) > .oc-map-line-path',
  ).length;
  for (const ghost of cameraGroup.querySelectorAll(EXIT_FLOW_SELECTOR)) {
    if (exitOutlines.has(ghost)) count++;
  }
  return count > MAX_ANIMATED_FLOW_LINES;
}

function scheduleLineZoom(cameraGroup: Element, zoom: number): void {
  const pending = pendingLineZoom.get(cameraGroup);
  if (pending) {
    pending.zoom = zoom;
    return;
  }
  const next = { zoom };
  pendingLineZoom.set(cameraGroup, next);
  let sampled: number | undefined;
  const draw = () => {
    if (cameraGroup.isConnected && sampled !== next.zoom) {
      // Compare two frames so a camera tick queued later in this frame can
      // publish its zoom before we decide the camera has stopped moving.
      sampled = next.zoom;
      requestAnimationFrame(draw);
      return;
    }
    pendingLineZoom.delete(cameraGroup);
    if (cameraGroup.isConnected) counterScaleLineOutlines(cameraGroup, next.zoom);
  };
  requestAnimationFrame(draw);
}

/**
 * Apply a camera transform to the map's camera group.
 * Toggles vector-effect="non-scaling-stroke" on features/borders while zoomed.
 */
export function applyMapCamera(svg: SVGElement, camera: Camera, layout: GeoMapLayout): void {
  const scope = svg.querySelector<SVGElement>('[data-geo-view-id="root"]') ?? svg;
  const cameraGroup = scope.querySelector('[data-oc-map-camera]');
  if (!cameraGroup) return;

  const vb = layout.mapSize;
  const isZoomed = Math.abs(camera.k - 1) > 1e-3;

  if (isZoomed) {
    cameraGroup.setAttribute('transform', cameraTransform(camera, vb));
    // Toggle non-scaling-stroke so strokes don't fatten when zoomed
    const paths = scope.querySelectorAll('.oc-map-feature, .oc-map-borders path');
    for (const p of paths) {
      p.setAttribute('vector-effect', 'non-scaling-stroke');
    }
  } else {
    cameraGroup.removeAttribute('transform');
    const paths = scope.querySelectorAll('.oc-map-feature, .oc-map-borders path');
    for (const p of paths) {
      p.removeAttribute('vector-effect');
    }
  }
  // The group transform scales both geometry and stroke back to screen size.
  const zoom = isZoomed ? camera.k : 1;
  counterScalePoints(cameraGroup, zoom);
  const previousZoom = numAttr(cameraGroup, 'data-line-zoom');
  if (
    cameraGroup.isConnected &&
    typeof requestAnimationFrame === 'function' &&
    previousZoom !== undefined &&
    (pendingLineZoom.has(cameraGroup) ||
      (previousZoom !== zoom && hasDenseLineOutlines(cameraGroup)))
  ) {
    counterScaleLineStrokes(cameraGroup, zoom);
    scheduleLineZoom(cameraGroup, zoom);
  } else {
    counterScaleLines(cameraGroup, zoom);
  }
  // A new camera group must paint at the current zoom before it can defer ticks.
  if (cameraGroup.isConnected && previousZoom !== zoom) {
    cameraGroup.setAttribute('data-line-zoom', String(zoom));
  }
}

/** Define the map viewport clip for both live zoom and terminal exports. */
export function ensureMapClip(
  svg: SVGSVGElement,
  layout: GeoMapLayout,
  clipId: string,
  ctx: RenderContext = createRenderContext(),
): void {
  if (svg.querySelector(`#${clipId}`)) return;
  let defs: SVGElement | null = svg.querySelector('defs');
  if (!defs) {
    defs = ctx.factory.svg('defs');
    svg.insertBefore(defs, svg.firstChild);
  }
  const clip = ctx.factory.svg('clipPath');
  clip.setAttribute('id', clipId);
  const rect = ctx.factory.svg('rect');
  rect.setAttribute('width', String(layout.area.width));
  rect.setAttribute('height', String(layout.area.height));
  clip.appendChild(rect);
  defs.appendChild(clip);
}

/**
 * Map flow line update transitions: builds keyed `ElementTween` tracks for
 * surviving, entering, and exiting flow lines on `update()`.
 *
 * Geometry comes from the previous and next `GeoMapLayout`s (never DOM
 * measurement), plus an optional pre-render snapshot so interrupted tweens
 * retarget from their drawn state and removed lines clone their live DOM
 * (including any `url()` defs) into exit ghosts.
 *
 * Surviving `arc` and `straight` lines interpolate their cubic control polygon
 * and screen widths (`strokeWidth`, `startWidth`), rebuilding the centerline
 * via `cubicPath` and the filled outline via `flowShapeFromPath` with the
 * active camera zoom `scale` for non-bundled lines. Great circles, curve-kind
 * changes, missing cubics, empty shapes, and duplicate keys snap.
 */

import type { GeoMapLayout, GeoMapLineMark } from '@opendata-ai/openchart-core';
import type { ScreenPoint } from '@opendata-ai/openchart-engine';
import { cubicPath, flowShapeFromPath } from '@opendata-ai/openchart-engine/internal';
import { interpolate, interpolateRgb } from 'd3-interpolate';
import { lineOutlineZoom, MAX_ANIMATED_FLOW_LINES, registerLineExitOutline } from './map-camera';
import { LINE_CASING_WIDTH, lineCasingFor } from './map-lines';
import { findGeoViewScene } from './map-view-renderer';
import { type ElementTween, makeGhost, numAttr, retainTweenFill } from './motion/element-tween';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Minimum interpolated destination width (guards spring undershoot past zero). */
const MIN_TWEEN_WIDTH = 1e-3;
/** Matches the `scale(k)` factor written by `cameraTransform` in `map-camera.ts`. */
const CAMERA_SCALE = /scale\(\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/;
export type CubicPoints = [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint];

/** Live drawn state recorded by an active line tween so an interrupt retargets cleanly. */
interface DrawnLineState {
  cubic: CubicPoints;
  strokeWidth: number;
  startWidth: number;
  counterScale: number;
  arrow: boolean;
}

interface DrawnLineFill {
  value: string;
  sourceSvg?: Element;
}

/** Captured pre-render DOM and drawn state for one flow line. */
export interface MapLineSnapshot {
  viewId: string;
  /** Live `g.oc-map-line` element from the previous SVG. */
  el: Element;
  /** Live path in the shared casing layer. */
  casingEl: Element | null;
  /** Outline as painted, including any camera change since the last tween frame. */
  shape: string;
  /** Camera zoom used when writing the captured outline. */
  outlineZoom: number;
  /** Group `opacity` attribute as drawn (e.g. mid-enter fade). */
  opacity: string | null;
  /** Casing `opacity` attribute as drawn when the casing lives outside `el`. */
  casingOpacity: string | null;
  /** Body `fill` as drawn when an earlier color tween was active. */
  fill?: DrawnLineFill;
  /** Active interpolated geometry if captured while an earlier line tween was running. */
  drawn?: DrawnLineState;
}

export type MapLineTransitionSnapshot = Map<string, MapLineSnapshot>;

export interface BuildLineTweensOptions {
  /** Pre-render line snapshot captured before `render()` replaced the SVG. */
  snapshot?: MapLineTransitionSnapshot;
}

interface IndexedLineMark {
  viewId: string;
  mark: GeoMapLineMark;
}

const activeLineStates = new WeakMap<Element, DrawnLineState>();
const activeLineFills = new WeakMap<Element, DrawnLineFill>();

// ---------------------------------------------------------------------------
// Key, color, zoom & DOM helpers (never build CSS selectors from line keys)
// ---------------------------------------------------------------------------

function lineViewId(el: Element): string {
  return el.closest('[data-geo-view-id]')?.getAttribute('data-geo-view-id') ?? 'root';
}

function scopedLineKey(key: string, viewId: string): string {
  return JSON.stringify([viewId, key]);
}

function isGhost(el: Element): boolean {
  return el.closest('.oc-ghost') !== null;
}

function isPlainColor(value: string): boolean {
  // D3 selects RGB interpolation for parsed colors and string interpolation
  // for other paints. The string branch keeps the target when the source has no numbers.
  return interpolate('#fff', value)(0) === 'rgb(255, 255, 255)';
}

const CSS_COLOR_FUNCTION = /^(?:rgba?|hsla?|hwb|oklch|lch|oklab|lab|color(?:-mix)?)\(/i;

function fillInterpolator(from: string, to: string): ((p: number) => string) | undefined {
  if (isPlainColor(from) && isPlainColor(to)) return interpolateRgb(from, to);
  const isSolid = (value: string) =>
    isPlainColor(value) ||
    (CSS_COLOR_FUNCTION.test(value.trim()) && !/\b(?:url|var)\s*\(/i.test(value));
  if (
    !isSolid(from) ||
    !isSolid(to) ||
    typeof CSS === 'undefined' ||
    !CSS.supports('color', `color-mix(in srgb, ${from}, ${to})`)
  ) {
    return;
  }
  return (p) => {
    if (p <= 0) return from;
    if (p >= 1) return to;
    return `color-mix(in srgb, ${from} ${100 * (1 - p)}%, ${to})`;
  };
}

/**
 * Read the camera zoom factor `k` in effect on `el`'s enclosing map camera
 * group, matching how `applyMapCamera` in `map-camera.ts` encodes it.
 */
function cameraZoomOf(el: Element): number {
  const camera = el.closest('[data-oc-map-camera]');
  const transform = camera?.getAttribute('transform');
  if (!transform) return 1;
  const match = CAMERA_SCALE.exec(transform);
  if (!match) return 1;
  const zoom = Number(match[1]);
  return Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
}

function hasValidCubic(cubic: GeoMapLineMark['cubic']): cubic is CubicPoints {
  if (!Array.isArray(cubic) || cubic.length !== 4) return false;
  return [...cubic].every(
    (pt) =>
      pt !== null &&
      pt !== undefined &&
      typeof pt.x === 'number' &&
      typeof pt.y === 'number' &&
      Number.isFinite(pt.x) &&
      Number.isFinite(pt.y),
  );
}

function cubicsEqual(a: CubicPoints, b: CubicPoints): boolean {
  for (let i = 0; i < 4; i++) {
    if (a[i].x !== b[i].x || a[i].y !== b[i].y) return false;
  }
  return true;
}

function lerpPoint(a: ScreenPoint, b: ScreenPoint, p: number): ScreenPoint {
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p };
}

function interpolateCubic(from: CubicPoints, to: CubicPoints, p: number): CubicPoints {
  return [
    lerpPoint(from[0], to[0], p),
    lerpPoint(from[1], to[1], p),
    lerpPoint(from[2], to[2], p),
    lerpPoint(from[3], to[3], p),
  ];
}

function casingForLine(line: Element): Element | null {
  const layer = line.closest('.oc-map-lines');
  const key = line.getAttribute('data-line-key');
  return layer && key !== null ? lineCasingFor(layer, key) : null;
}

/** Index the first non-ghost `g.oc-map-line[data-line-key]` per scoped key. */
function indexLineGroups(root: ParentNode): Map<string, Element> {
  const groups = new Map<string, Element>();
  for (const el of root.querySelectorAll('.oc-map-line[data-line-key]')) {
    if (isGhost(el)) continue;
    const key = el.getAttribute('data-line-key');
    if (key === null) continue;
    const scoped = scopedLineKey(key, lineViewId(el));
    if (!groups.has(scoped)) groups.set(scoped, el);
  }
  return groups;
}

/** Index the first `GeoMapLineMark` per scoped key (duplicate keys: tween first, snap rest). */
function indexLayoutMarks(layout: GeoMapLayout | null | undefined): Map<string, IndexedLineMark> {
  const byKey = new Map<string, IndexedLineMark>();
  if (!layout) return byKey;
  if (layout.views) {
    for (const view of layout.views) {
      for (const mark of view.lineMarks ?? []) {
        if (typeof mark.key !== 'string') continue;
        const scopedKey = scopedLineKey(mark.key, view.viewId);
        if (!byKey.has(scopedKey)) {
          byKey.set(scopedKey, { viewId: view.viewId, mark });
        }
      }
    }
    return byKey;
  }
  for (const mark of layout.lineMarks ?? []) {
    if (typeof mark.key !== 'string') continue;
    const scopedKey = scopedLineKey(mark.key, 'root');
    if (!byKey.has(scopedKey)) {
      byKey.set(scopedKey, { viewId: 'root', mark });
    }
  }
  return byKey;
}

// ---------------------------------------------------------------------------
// Snapshot capture (called before `render()` cancels an in-flight tween)
// ---------------------------------------------------------------------------

/**
 * Capture live flow line DOM elements and any in-flight drawn geometry/fill
 * before a map re-render replaces the SVG and cancels an active tween.
 */
export function captureLineSnapshot(svg: SVGElement | null): MapLineTransitionSnapshot {
  const lines: MapLineTransitionSnapshot = new Map();
  if (!svg) return lines;
  for (const [scopedKey, el] of indexLineGroups(svg)) {
    const shape = el.querySelector('.oc-map-line-path')?.getAttribute('d');
    if (shape == null) continue;
    const casingEl = casingForLine(el);
    lines.set(scopedKey, {
      viewId: lineViewId(el),
      el,
      casingEl,
      shape,
      outlineZoom: numAttr(el, 'data-line-zoom') ?? 1,
      opacity: el.getAttribute('opacity'),
      casingOpacity: casingEl?.getAttribute('opacity') ?? null,
      fill: activeLineFills.get(el),
      drawn: activeLineStates.get(el),
    });
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Exit ghost helpers
// ---------------------------------------------------------------------------

interface GhostParents {
  linesParent: Element;
  casingsParent: Element;
  insertBefore: Element | null;
}

function resolveGhostParents(root: SVGElement, viewId: string): GhostParents | null {
  const scope = findGeoViewScene(root, viewId) ?? (viewId === 'root' ? root : null);
  const camera = scope?.querySelector('[data-oc-map-camera]');
  if (!camera) return null;
  let linesGroup: Element | null = null;
  let pointsGroup: Element | null = null;
  for (const child of camera.children) {
    if (child.classList.contains('oc-map-lines')) linesGroup = child;
    else if (child.classList.contains('oc-map-points')) pointsGroup = child;
  }
  if (linesGroup) {
    let casingsGroup: Element | null = null;
    for (const child of linesGroup.children) {
      if (child.classList.contains('oc-map-line-casings')) {
        casingsGroup = child;
        break;
      }
    }
    return {
      linesParent: linesGroup,
      casingsParent: casingsGroup ?? linesGroup,
      insertBefore: null,
    };
  }
  return {
    linesParent: camera,
    casingsParent: camera,
    insertBefore: pointsGroup,
  };
}

function sanitizeLineGhost(ghost: Element): void {
  for (const node of [ghost, ...ghost.querySelectorAll('*')]) {
    node.removeAttribute('data-line-key');
    if (node !== ghost && node.hasAttribute('pointer-events')) {
      node.setAttribute('pointer-events', 'none');
    }
  }
}

interface LineGhosts {
  ghost: Element;
  body: Element | null;
  casing?: Element;
}

function placeCasing(casing: Element, parents: GhostParents): void {
  if (parents.casingsParent !== parents.linesParent) return;
  const anchor =
    [...parents.linesParent.children].find((child) =>
      child.matches('.oc-map-line, .oc-map-line-exit, .oc-map-line-path.oc-ghost'),
    ) ?? parents.insertBefore;
  if (anchor) parents.linesParent.insertBefore(casing, anchor);
}

function restoreLineGhostDrawn(
  bodyPath: Element | null,
  bodyGhost: Element,
  casingGhost: Element | undefined,
  before: MapLineSnapshot,
): void {
  bodyPath?.setAttribute('d', before.shape);
  casingGhost?.setAttribute('d', before.shape);
  if (bodyPath && before.fill) {
    retainTweenFill(bodyPath, before.fill.value, before.fill.sourceSvg, bodyGhost);
  }
  if (before.opacity === null) bodyGhost.removeAttribute('opacity');
  else bodyGhost.setAttribute('opacity', before.opacity);
  if (casingGhost) {
    if (before.casingOpacity === null) casingGhost.removeAttribute('opacity');
    else casingGhost.setAttribute('opacity', before.casingOpacity);
  }
}

function mountExitGhostsFromSnapshot(
  before: MapLineSnapshot,
  parents: GhostParents,
): LineGhosts | undefined {
  if (!before.shape) return;
  let casingGhost: Element | undefined;
  if (before.casingEl) {
    casingGhost = makeGhost(before.casingEl, parents.casingsParent);
    sanitizeLineGhost(casingGhost);
    placeCasing(casingGhost, parents);
  }

  const bodyGhost = makeGhost(before.el, parents.linesParent);
  // The camera keys live lines by their authored key. Exit pairs have their
  // own zoom writer and must stay out of that lookup.
  bodyGhost.classList.replace('oc-map-line', 'oc-map-line-exit');
  sanitizeLineGhost(bodyGhost);
  if (parents.insertBefore) {
    parents.linesParent.insertBefore(bodyGhost, parents.insertBefore);
  }
  const bodyPath = bodyGhost.querySelector<SVGElement>('.oc-map-line-path');
  if (bodyPath) bodyPath.style.transition = 'none';
  restoreLineGhostDrawn(bodyPath, bodyGhost, casingGhost, before);
  return { ghost: bodyGhost, body: bodyPath, casing: casingGhost };
}

function synthesizeExitGhosts(
  mark: GeoMapLineMark,
  parents: GhostParents,
  doc: Document,
): LineGhosts | undefined {
  const zoom = cameraZoomOf(parents.linesParent);
  const d = outlineAtZoom(mark, zoom);
  if (!d) return;

  let casing: Element | undefined;
  if (mark.casing) {
    casing = doc.createElementNS(SVG_NS, 'path');
    casing.setAttribute('class', 'oc-map-line-casing oc-ghost');
    casing.setAttribute('d', d);
    casing.setAttribute('fill', 'none');
    casing.setAttribute('stroke', mark.casing);
    casing.setAttribute('stroke-width', String(LINE_CASING_WIDTH / zoom));
    casing.setAttribute('stroke-linejoin', 'round');
    casing.setAttribute('aria-hidden', 'true');
    casing.setAttribute('pointer-events', 'none');
    parents.casingsParent.appendChild(casing);
    placeCasing(casing, parents);
  }

  const body = doc.createElementNS(SVG_NS, 'path');
  body.setAttribute('class', 'oc-map-line-path oc-ghost');
  body.setAttribute('d', d);
  body.setAttribute('fill', mark.stroke);
  body.setAttribute('fill-opacity', String(mark.strokeOpacity));
  body.setAttribute('aria-hidden', 'true');
  body.setAttribute('pointer-events', 'none');
  if (parents.insertBefore) {
    parents.linesParent.insertBefore(body, parents.insertBefore);
  } else {
    parents.linesParent.appendChild(body);
  }
  return { ghost: body, body, casing };
}

/** Exit geometry stays frozen in map coordinates, with screen-sized widths. */
function registerExitZoom(
  ghosts: LineGhosts,
  mark: GeoMapLineMark,
  before: MapLineSnapshot | undefined,
): void {
  const drawn = before?.drawn;
  const centerline = drawn ? cubicPath(drawn.cubic) : mark.centerline;
  const width = drawn?.strokeWidth ?? mark.strokeWidth;
  const startWidth = drawn?.startWidth ?? mark.startWidth;
  const arrow = drawn?.arrow ?? mark.arrow;
  const counterScale = drawn?.counterScale ?? (mark.bundled ? 0 : 1);
  const currentZoom = cameraZoomOf(ghosts.ghost);
  ghosts.casing?.setAttribute('stroke-width', String(LINE_CASING_WIDTH / currentZoom));
  if (counterScale === 0) return;
  let lastZoom = before?.outlineZoom ?? currentZoom;
  const draw = (zoom: number) => {
    if (zoom === lastZoom) return;
    lastZoom = zoom;
    const { shape } = flowShapeFromPath(centerline, {
      width,
      startWidth,
      arrow,
      scale: 1 + (zoom - 1) * counterScale,
    });
    ghosts.body?.setAttribute('d', shape);
    ghosts.casing?.setAttribute('d', shape);
  };
  // The snapshot may predate the latest dense camera tick.
  draw(currentZoom);
  registerLineExitOutline(ghosts.ghost, draw);
}

function outlineAtZoom(mark: GeoMapLineMark, zoom: number): string {
  if (!mark.shape || mark.bundled || zoom === 1) return mark.shape;
  return (
    flowShapeFromPath(mark.centerline, {
      width: mark.strokeWidth,
      startWidth: mark.startWidth,
      arrow: mark.arrow,
      scale: zoom,
    }).shape || mark.shape
  );
}

/** Camera writes use the same centerline and width profile the tween has drawn. */
function writeCameraGeometry(
  group: Element,
  width: number,
  startWidth: number,
  arrow: boolean,
  counterScale: number,
): void {
  group.setAttribute('data-width', String(width));
  group.setAttribute('data-start-width', String(startWidth));
  if (arrow) group.setAttribute('data-arrow', 'true');
  else group.removeAttribute('data-arrow');
  if (counterScale === 0) group.setAttribute('data-bundled', 'true');
  else group.removeAttribute('data-bundled');
  if (counterScale > 0 && counterScale < 1) {
    group.setAttribute('data-line-counter-scale', String(counterScale));
  } else {
    group.removeAttribute('data-line-counter-scale');
  }
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

/**
 * Build element tweens for map flow lines transitioning from `prevLayout` to
 * `nextLayout` on the newly rendered `root` SVG.
 *
 * Returns `ElementTween[]` ready for `runElementTweens`.
 */
export function buildLineTweens(
  prevLayout: GeoMapLayout | null | undefined,
  nextLayout: GeoMapLayout | null | undefined,
  root: SVGElement,
  options?: BuildLineTweensOptions,
): ElementTween[] {
  const tweens: ElementTween[] = [];
  const prevMarks = indexLayoutMarks(prevLayout);
  const nextMarks = indexLayoutMarks(nextLayout);
  const snapshot = options?.snapshot;

  if (prevMarks.size === 0 && nextMarks.size === 0 && (!snapshot || snapshot.size === 0)) {
    return tweens;
  }

  const lineGroups = indexLineGroups(root);
  const outlineTweens: ElementTween[] = [];
  for (const [scopedKey, nextEntry] of nextMarks) {
    const lineGroup = lineGroups.get(scopedKey);
    if (!lineGroup) continue;
    const bodyPath = lineGroup.querySelector('.oc-map-line-path');
    if (!bodyPath) continue;
    const casingPath = casingForLine(lineGroup);
    const prevEntry = prevMarks.get(scopedKey);
    const before = snapshot?.get(scopedKey);

    // Entering line: fade group (and separate casing when in a shared casings layer).
    if (!prevEntry) {
      tweens.push({ kind: 'enter', el: lineGroup, paired: casingPath ?? undefined });
      continue;
    }

    // Capture reads the opacity before render() settles the previous tween.
    if (before?.opacity != null) {
      const fromOpacity = Number(before.opacity);
      if (Number.isFinite(fromOpacity) && fromOpacity < 1) {
        tweens.push({ kind: 'enter', el: lineGroup, paired: casingPath ?? undefined, fromOpacity });
      }
    }
    const prevMark = prevEntry.mark;
    const nextMark = nextEntry.mark;
    const drawn = before?.drawn;

    // Great-circle lines and curve-kind changes snap.
    if (prevMark.curve !== nextMark.curve || nextMark.curve === 'great-circle') {
      continue;
    }

    const fromCubic = drawn?.cubic ?? prevMark.cubic;
    const toCubic = nextMark.cubic;
    const fromWidth = drawn?.strokeWidth ?? prevMark.strokeWidth;
    const toWidth = nextMark.strokeWidth;
    const fromStartWidth = drawn?.startWidth ?? prevMark.startWidth;
    const toStartWidth = nextMark.startWidth;

    // Invalid or empty geometry on either side snaps cleanly without throwing.
    if (
      !hasValidCubic(fromCubic) ||
      !hasValidCubic(toCubic) ||
      !prevMark.shape ||
      !nextMark.shape ||
      !Number.isFinite(fromWidth) ||
      fromWidth <= 0 ||
      !Number.isFinite(toWidth) ||
      toWidth <= 0 ||
      !Number.isFinite(fromStartWidth) ||
      fromStartWidth < 0 ||
      !Number.isFinite(toStartWidth) ||
      toStartWidth < 0
    ) {
      continue;
    }

    const hitPath = lineGroup.querySelector('.oc-map-line-hit');

    const fromCounterScale = drawn?.counterScale ?? (prevMark.bundled ? 0 : 1);
    const toCounterScale = nextMark.bundled ? 0 : 1;
    const fromArrow = drawn?.arrow ?? Boolean(prevMark.arrow);
    const arrow = Boolean(nextMark.arrow);

    const geometryChanged =
      !cubicsEqual(fromCubic, toCubic) ||
      fromWidth !== toWidth ||
      fromStartWidth !== toStartWidth ||
      fromCounterScale !== toCounterScale ||
      fromArrow !== arrow;

    if (geometryChanged) {
      const alsoHold: Element[] = [bodyPath];
      if (casingPath) alsoHold.push(casingPath);
      if (hitPath) alsoHold.push(hitPath);

      outlineTweens.push({
        kind: 'custom',
        el: lineGroup,
        alsoHold,
        apply(p) {
          const cubic = p === 1 ? toCubic : interpolateCubic(fromCubic, toCubic, p);
          const sampledWidth = fromWidth + (toWidth - fromWidth) * p;
          const width = p === 1 ? toWidth : sampledWidth > 0 ? sampledWidth : MIN_TWEEN_WIDTH;
          const startWidth =
            p === 1
              ? toStartWidth
              : Math.max(0, fromStartWidth + (toStartWidth - fromStartWidth) * p);
          const opening = p === 0 && !activeLineStates.has(lineGroup) ? before : undefined;
          const k = opening?.outlineZoom ?? lineOutlineZoom(lineGroup, cameraZoomOf(lineGroup));
          const centerline = p === 1 ? nextMark.centerline : cubicPath(cubic);
          const counterScale = Math.max(
            0,
            Math.min(1, fromCounterScale + (toCounterScale - fromCounterScale) * p),
          );
          const showArrow = p === 1 ? arrow : fromArrow;
          const shape =
            opening?.shape ??
            (p === 1
              ? outlineAtZoom(nextMark, k)
              : flowShapeFromPath(centerline, {
                  width,
                  startWidth,
                  arrow: showArrow,
                  scale: 1 + (k - 1) * counterScale,
                }).shape);
          lineGroup.setAttribute('data-line-zoom', String(k));
          hitPath?.setAttribute('d', centerline);
          writeCameraGeometry(lineGroup, width, startWidth, showArrow, counterScale);
          bodyPath.setAttribute('d', shape);
          casingPath?.setAttribute('d', shape);
          activeLineStates.set(lineGroup, {
            cubic,
            strokeWidth: width,
            startWidth,
            counterScale,
            arrow: showArrow,
          });
        },
        final() {
          const k = lineOutlineZoom(lineGroup, cameraZoomOf(lineGroup));
          const finalShape = outlineAtZoom(nextMark, k);
          lineGroup.setAttribute('data-line-zoom', String(k));
          bodyPath.setAttribute('d', finalShape);
          casingPath?.setAttribute('d', finalShape);
          hitPath?.setAttribute('d', nextMark.centerline);
          writeCameraGeometry(lineGroup, toWidth, toStartWidth, arrow, toCounterScale);
          activeLineStates.delete(lineGroup);
        },
      });
    }

    const fromFill = before?.fill ?? {
      value: prevMark.stroke,
      sourceSvg: before?.el.closest('svg') ?? undefined,
    };
    const fromColor = fromFill.value;
    const toColor = nextMark.stroke;
    if (fromColor && toColor && fromColor !== toColor) {
      const interp = fillInterpolator(fromColor, toColor);
      if (interp) {
        tweens.push({
          kind: 'custom',
          el: lineGroup,
          alsoHold: [bodyPath],
          apply(p) {
            const color = interp(p);
            bodyPath.setAttribute('fill', color);
            activeLineFills.set(lineGroup, { value: color });
          },
          final() {
            bodyPath.setAttribute('fill', toColor);
            activeLineFills.delete(lineGroup);
          },
        });
      } else {
        // Hold the source paint, including old SVG defs, until the tween settles.
        let releaseFill: (() => void) | undefined;
        tweens.push({
          kind: 'custom',
          el: lineGroup,
          alsoHold: [bodyPath],
          apply() {
            if (releaseFill) return;
            releaseFill = retainTweenFill(bodyPath, fromColor, fromFill.sourceSvg);
            activeLineFills.set(lineGroup, fromFill);
          },
          final() {
            bodyPath.setAttribute('fill', toColor);
            releaseFill?.();
            activeLineFills.delete(lineGroup);
          },
        });
      }
    }
  }

  // The renderer already painted the final outlines. Color and opacity
  // tweens can still run without rebuilding them.
  if (outlineTweens.length <= MAX_ANIMATED_FLOW_LINES) {
    for (const tween of outlineTweens) tweens.push(tween);
  }

  // Exiting lines: clone body (and separate casing when in a shared layer) as ghosts.
  for (const [scopedKey, prevEntry] of prevMarks) {
    if (nextMarks.has(scopedKey)) continue;
    const before = snapshot?.get(scopedKey);
    const parents = resolveGhostParents(root, before?.viewId ?? prevEntry.viewId);
    if (!parents) continue;
    const ghosts = before
      ? mountExitGhostsFromSnapshot(before, parents)
      : snapshot
        ? undefined
        : synthesizeExitGhosts(prevEntry.mark, parents, root.ownerDocument);
    if (ghosts) {
      registerExitZoom(ghosts, prevEntry.mark, before);
      tweens.push({
        kind: 'exit',
        ghost: ghosts.ghost,
        paired: ghosts.casing,
      });
    }
  }

  return tweens;
}

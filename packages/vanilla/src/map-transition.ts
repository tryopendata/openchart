/**
 * Map update transition: the geo map's adapter onto the shared keyed element
 * tween (`motion/element-tween.ts`).
 *
 * Captures current fill colors (and, for the point layer, size, anchor and
 * the point element itself) before a re-render, then hands the from/to pairs to
 * `runElementTweens`, which owns timing (`update.ease`/spring and the exit
 * phase), the synchronous from-state, ghosts and cancellation.
 *
 * Features tween fill only: their geometry is a projected path, and morphing
 * one path `d` string into another is the intractable case the chart driver
 * handles with freeze-and-crossfade. Point paths are rebuilt from the sampled
 * size and anchor at the current camera zoom. Entering points fade in;
 * removed points leave a fading ghost.
 */

import type { GeoMapLayout } from '@opendata-ai/openchart-core';
import { mapPointPathAtZoom, readMapPointPath } from './map-camera';
import {
  buildLineTweens,
  captureLineSnapshot,
  type MapLineTransitionSnapshot,
} from './map-line-transition';
import { findGeoViewScene } from './map-view-renderer';
import {
  type ElementTween,
  type ElementTweenHandle,
  type ElementTweenOptions,
  makeGhost,
  numAttr,
  runElementTweens,
} from './motion/element-tween';

/** Per-point geometry captured alongside fill so it can be tweened. */
export interface MapPointSnapshot {
  fill?: string;
  r?: number;
  cx?: number;
  cy?: number;
  path?: NonNullable<ReturnType<typeof readMapPointPath>> & { d: string };
  /** Opacity attribute as drawn (an in-flight enter fade writes it). */
  opacity?: string | null;
  /**
   * The live point. The re-render detaches the old SVG intact, so this stays
   * the exit ghost's source without a clone per point per update; `makeGhost`
   * clones it only when the point is actually removed.
   */
  el?: Element;
  /** The geo view the point was drawn in (`data-geo-view-id`), null outside views. */
  viewId?: string | null;
}

/** Keyed paint and point geometry captured before a map re-render. */
export interface MapTransitionSnapshot {
  /** Feature fills, keyed by `data-key`. */
  fills: Map<string, string>;
  /** Point fill + geometry, keyed by view and point key. */
  points: Map<string, MapPointSnapshot>;
  /** Flow line DOM + in-flight drawn state, keyed by view and line key. */
  lines?: MapLineTransitionSnapshot;
}

/** Optional previous and next compiled layouts for layout-driven layer transitions. */
export interface MapTransitionLayouts {
  prevLayout?: GeoMapLayout | null;
  nextLayout?: GeoMapLayout | null;
}

const POINT_GEOMETRY = ['r', 'cx', 'cy'] as const;
const PATH_GEOMETRY = { size: 'data-base-size', cx: 'data-cx', cy: 'data-cy' } as const;
const PATH_FIELDS = ['size', 'cx', 'cy'] as const;

function pointViewId(point: Element): string | null {
  return point.closest('[data-geo-view-id]')?.getAttribute('data-geo-view-id') ?? null;
}

function scopedPointKey(key: string, viewId: string | null): string {
  return viewId === null ? key : JSON.stringify([viewId, key]);
}

/**
 * Snapshot the current paint/geometry of a rendered map.
 *
 * Point keys are stored in their own map rather than being namespaced into the
 * feature map, so a point and a feature that happen to share an id can't
 * collide.
 */
export function captureMapSnapshot(
  svg: SVGElement | null,
): MapTransitionSnapshot & { lines: MapLineTransitionSnapshot } {
  const fills = new Map<string, string>();
  const points = new Map<string, MapPointSnapshot>();
  const lines = captureLineSnapshot(svg);
  if (!svg) return { fills, points, lines };

  const paths = svg.querySelectorAll('.oc-map-feature[data-key]');
  for (const p of paths) {
    const key = p.getAttribute('data-key');
    const fill = p.getAttribute('fill');
    if (key && fill) fills.set(key, fill);
  }

  const pts = svg.querySelectorAll('.oc-map-point[data-point-key]');
  for (const p of pts) {
    const key = p.getAttribute('data-point-key');
    if (key === null) continue;
    const viewId = pointViewId(p);
    const path = readMapPointPath(p);
    const d = p.getAttribute('d');
    points.set(scopedPointKey(key, viewId), {
      fill: p.getAttribute('fill') ?? undefined,
      r: numAttr(p, 'r'),
      cx: numAttr(p, 'cx'),
      cy: numAttr(p, 'cy'),
      ...(path && d !== null ? { path: { ...path, d } } : {}),
      opacity: p.getAttribute('opacity'),
      el: p,
      viewId,
    });
  }

  return { fills, points, lines };
}

function restoreDrawn(ghost: Element, drawn: MapPointSnapshot): void {
  // A url() paint never tweens (so it is already as drawn), and makeGhost has
  // re-homed it onto the new SVG's defs: leave it.
  if (drawn.fill !== undefined && !drawn.fill.includes('url(')) {
    ghost.setAttribute('fill', drawn.fill);
  }
  for (const attr of POINT_GEOMETRY) {
    const value = drawn[attr];
    if (value !== undefined) ghost.setAttribute(attr, String(value));
  }
  if (drawn.path) {
    ghost.setAttribute('d', drawn.path.d);
    for (const field of PATH_FIELDS) {
      ghost.setAttribute(PATH_GEOMETRY[field], String(drawn.path[field]));
    }
  }
  if (drawn.opacity === null) ghost.removeAttribute('opacity');
  else if (drawn.opacity !== undefined) ghost.setAttribute('opacity', drawn.opacity);
}

interface MovingPointPath {
  point: Element;
  finalPath: string;
  finalZoom: number;
}

function tweenPointGeometry(
  tweens: ElementTween[],
  point: Element,
  before: MapPointSnapshot,
): MovingPointPath | undefined {
  const after = readMapPointPath(point);
  const crossesSpike = (before.path?.shape === 'spike') !== (after?.shape === 'spike');
  if (!after) {
    const baseRadius = numAttr(point, 'data-base-r');
    const shownRadius = numAttr(point, 'r');
    const scale =
      baseRadius && shownRadius !== undefined
        ? shownRadius / baseRadius
        : 1 / (before.path?.zoom ?? 1);
    const from = before.path
      ? {
          r: crossesSpike ? shownRadius : before.path.size * scale,
          cx: before.path.cx,
          cy: before.path.cy,
        }
      : before;
    for (const attr of POINT_GEOMETRY) {
      const to = numAttr(point, attr);
      const start = from[attr];
      if (start === undefined || to === undefined || start === to) continue;
      tweens.push({ kind: 'number', el: point, attr, from: start, to });
    }
    return;
  }

  const { size, cx, cy } = before.path ?? {
    size: before.r === undefined ? undefined : before.r * after.zoom,
    cx: before.cx,
    cy: before.cy,
  };
  const d = point.getAttribute('d');
  if (size === undefined || cx === undefined || cy === undefined || d === null) return;
  const firstTrack = tweens.length;
  const geometry = { size: crossesSpike ? after.size : size, cx, cy };
  for (const field of PATH_FIELDS) {
    const start = geometry[field];
    if (start === after[field]) continue;
    tweens.push({
      kind: 'number',
      el: point,
      attr: PATH_GEOMETRY[field],
      from: start,
      to: after[field],
    });
  }
  if (tweens.length > firstTrack) return { point, finalPath: d, finalZoom: after.zoom };
}

function drawMovingPointPaths(
  moving: MovingPointPath[],
  tween: ElementTweenHandle,
): ElementTweenHandle {
  if (!moving.length || !tween.running) return tween;

  // Queue after the shared tween so it samples all geometry attributes first.
  let frame = 0;
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  function draw() {
    for (const { point, finalPath, finalZoom } of moving) {
      const path = readMapPointPath(point);
      if (!path) continue;
      const d = !tween.running && path.zoom === finalZoom ? finalPath : mapPointPathAtZoom(path);
      point.setAttribute('d', d);
    }
    if (tween.running) frame = requestAnimationFrame(draw);
    else finish();
  }
  draw();
  return {
    get running() {
      return tween.running;
    },
    finished,
    cancel() {
      cancelAnimationFrame(frame);
      tween.cancel();
      draw();
    },
  };
}

/** Where a removed point's ghost goes: its view's camera, beside the live points. */
function ghostParent(svg: SVGElement, viewId: string | null | undefined): Element | null {
  const scope = viewId ? findGeoViewScene(svg, viewId) : svg;
  const camera = scope?.querySelector('[data-oc-map-camera]');
  if (!camera) return null;
  for (const child of camera.children) {
    if (child.classList.contains('oc-map-points')) return child;
  }
  return camera;
}

/**
 * Tween a re-rendered map from a previous snapshot to its current state.
 *
 * The SVG is already rendered in its final state when this is called; the
 * element tween writes every from-value back synchronously before the first
 * frame, so the first painted frame never shows the final state.
 */
export function runMapFillTransition(
  svg: SVGElement,
  snapshot: MapTransitionSnapshot,
  opts: ElementTweenOptions,
  layouts?: MapTransitionLayouts,
): ElementTweenHandle {
  const tweens: ElementTween[] = [];
  const moving: MovingPointPath[] = [];

  const features = svg.querySelectorAll('.oc-map-feature[data-key]');
  for (const p of features) {
    const key = p.getAttribute('data-key');
    const to = p.getAttribute('fill');
    const from = key ? snapshot.fills.get(key) : undefined;
    // A url() paint on either side snaps inside the element tween.
    if (from && to && from !== to) tweens.push({ kind: 'color', el: p, attr: 'fill', from, to });
  }

  const kept = new Set<string>();
  const points = svg.querySelectorAll('.oc-map-point[data-point-key]');
  for (const p of points) {
    const key = p.getAttribute('data-point-key');
    if (key === null) continue;
    const scopedKey = scopedPointKey(key, pointViewId(p));
    const before = snapshot.points.get(scopedKey);
    if (!before) {
      tweens.push({ kind: 'enter', el: p });
      continue;
    }
    kept.add(scopedKey);

    const toFill = p.getAttribute('fill');
    if (before.fill && toFill && before.fill !== toFill) {
      tweens.push({ kind: 'color', el: p, attr: 'fill', from: before.fill, to: toFill });
    }

    const path = tweenPointGeometry(tweens, p, before);
    if (path) moving.push(path);
  }

  for (const [key, before] of snapshot.points) {
    if (kept.has(key) || !before.el) continue;
    const parent = ghostParent(svg, before.viewId);
    if (!parent) continue;
    const ghost = makeGhost(before.el, parent);
    // Keyed lookups (the next snapshot, hover) must never find the ghost.
    ghost.removeAttribute('data-point-key');
    // Cancelling an interrupted tween snapped the old point to its final
    // state; the ghost leaves from where it was drawn at capture.
    restoreDrawn(ghost, before);
    tweens.push({ kind: 'exit', ghost });
  }

  const lineTweens = layouts
    ? buildLineTweens(layouts.prevLayout, layouts.nextLayout, svg, { snapshot: snapshot.lines })
    : [];
  return drawMovingPointPaths(moving, runElementTweens(tweens.concat(lineTweens), opts));
}

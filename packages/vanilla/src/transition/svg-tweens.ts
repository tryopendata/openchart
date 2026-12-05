import type {
  ArcMark,
  AreaMark,
  ChartLayout,
  DataRow,
  GradientDef,
  LineMark,
  PointMark,
  RectMark,
  RuleMarkLayout,
  TextMarkLayout,
  TickMarkLayout,
} from '@opendata-ai/openchart-core';
import { buildGradientDefs, resolveMarkFill } from '../gradient-utils';
import { buildPatternDefs } from '../pattern-utils';
import { createRenderContext } from '../render-context';
import { renderSingleMark } from '../renderers/marks';
import { resolveLineElement } from './apply';
import { isPaintReference } from './chrome-tweens';
import type { MarkDomIndex } from './dom-index';
import {
  geomFromMark,
  mergeKeyOrder,
  normalizePointArrays,
  resolveRectShapeElement,
} from './interpolate';
import type { ArcGeom, AreaTween, GeometrySnapshot, RectGeom, Tween } from './types';

/**
 * Reused-scratch object for the partial-corner-radius rect path rebuild
 * (`applyGeomToElement`). Only allocated for marks that actually have
 * partial corner rounding, since the vast majority of rects don't.
 */
function buildCornerScratch(mark: RectMark): RectMark | undefined {
  const sides = mark.cornerRadiusSides;
  const partialCorners =
    !!sides && (!sides.tl || !sides.tr || !sides.br || !sides.bl) && !!mark.cornerRadius;
  return partialCorners ? { ...mark } : undefined;
}

/** Cache a line mark's `<path>` child once, instead of re-querying per frame. */
function resolveLinePathEl(el: SVGElement): SVGElement | null {
  return el.querySelector('path') as SVGElement | null;
}

/** Cache an area mark's fill/top-stroke `<path>` children once. */
function resolveAreaPathEls(el: SVGElement): {
  fillPathEl: SVGElement | null;
  topPathEl: SVGElement | null;
} {
  const paths = el.querySelectorAll('path');
  return {
    fillPathEl: (paths[0] as SVGElement | undefined) ?? null,
    topPathEl: (paths[1] as SVGElement | undefined) ?? null,
  };
}

// ---------------------------------------------------------------------------
// Gradient ghost helper
// ---------------------------------------------------------------------------

/**
 * For marks with gradient fills, resolve the gradient to a url(#id) reference
 * using the ghost gradient map. This ensures ghosts reference valid gradient
 * IDs in the new SVG's <defs>.
 */
export function resolveGhostGradientFill<T extends { fill?: string | GradientDef }>(
  mark: T,
  ghostGradientMap: Map<string, string>,
): T {
  if (!mark.fill || typeof mark.fill === 'string' || ghostGradientMap.size === 0) return mark;
  const resolved = resolveMarkFill(mark.fill, ghostGradientMap);
  return { ...mark, fill: resolved };
}

// ---------------------------------------------------------------------------
// Rect tween building (extracted from original runTransition)
// ---------------------------------------------------------------------------

export function buildRectTweens(
  prevLayout: ChartLayout,
  nextLayout: ChartLayout,
  marksContainer: SVGElement,
  dom: MarkDomIndex,
  tweens: Tween[],
  ghosts: SVGElement[],
  ghostGradientMap: Map<string, string>,
  fromSnapshot?: GeometrySnapshot,
): void {
  const prevRects = prevLayout.marks.filter((m): m is RectMark => m.type === 'rect');
  const nextRects = nextLayout.marks.filter((m): m is RectMark => m.type === 'rect');

  const prevByKey = new Map<string, RectMark>();
  for (const m of prevRects) {
    if (m.key) prevByKey.set(m.key, m);
  }
  const nextByKey = new Map<string, RectMark>();
  for (const m of nextRects) {
    if (m.key) nextByKey.set(m.key, m);
  }

  // Updated
  for (const [key, next] of nextByKey) {
    const prev = prevByKey.get(key);
    if (!prev) continue;
    const el = dom.any(key);
    if (!el) continue;

    // Retarget: use snapshot geometry if available (interrupted transition)
    let fromGeom = geomFromMark(prev);
    const snap = fromSnapshot?.get(key);
    if (snap && snap.type === 'rect') {
      fromGeom = { x: snap.x, y: snap.y, width: snap.width, height: snap.height };
    }

    // Only when the two differ: a histogram gaining or losing a color group
    // flips between opaque and the overlap opacity, and an un-tweened fill
    // would snap on frame one while the geometry eased.
    const prevFillOpacity = prev.fillOpacity ?? 1;
    const nextFillOpacity = next.fillOpacity ?? 1;
    const fillOpacityChanged = prevFillOpacity !== nextFillOpacity;

    tweens.push({
      tweenType: 'rect',
      kind: 'update',
      el,
      from: fromGeom,
      to: geomFromMark(next),
      mark: next,
      ...(fillOpacityChanged
        ? { fromFillOpacity: prevFillOpacity, toFillOpacity: nextFillOpacity }
        : {}),
      shapeEl: resolveRectShapeElement(el),
      cornerScratch: buildCornerScratch(next),
    });
  }

  // Entered
  for (const [key, next] of nextByKey) {
    if (prevByKey.has(key)) continue;
    const el = dom.any(key);
    if (!el) continue;

    let fromGeom: RectGeom;
    if (next.orient === 'horizontal') {
      fromGeom = { x: next.x, y: next.y, width: 0, height: next.height };
    } else {
      fromGeom = { x: next.x, y: next.y + next.height, width: next.width, height: 0 };
    }

    tweens.push({
      tweenType: 'rect',
      kind: 'enter',
      el,
      from: fromGeom,
      to: geomFromMark(next),
      mark: next,
      shapeEl: resolveRectShapeElement(el),
      cornerScratch: buildCornerScratch(next),
    });
  }

  // Exited
  for (const [key, prev] of prevByKey) {
    if (nextByKey.has(key)) continue;
    // Resolve gradient fill for ghost if needed
    const ghostMark = resolveGhostGradientFill(prev, ghostGradientMap);
    const ghost = renderSingleMark(ghostMark, 0);
    if (!ghost) continue;
    ghost.classList.add('oc-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('pointer-events', 'none');
    ghost.removeAttribute('data-key');
    marksContainer.appendChild(ghost);
    ghosts.push(ghost);

    let toGeom: RectGeom;
    if (prev.orient === 'horizontal') {
      toGeom = { x: prev.x, y: prev.y, width: 0, height: prev.height };
    } else {
      toGeom = { x: prev.x, y: prev.y + prev.height, width: prev.width, height: 0 };
    }

    tweens.push({
      tweenType: 'rect',
      kind: 'exit',
      el: ghost,
      from: geomFromMark(prev),
      to: toGeom,
      mark: prev,
      shapeEl: resolveRectShapeElement(ghost),
      cornerScratch: buildCornerScratch(prev),
      ghost,
      fromOpacity: 1,
      toOpacity: 0,
    });
  }
}

// ---------------------------------------------------------------------------
// Line tween building
// ---------------------------------------------------------------------------

export function buildLineTweens(
  prevLayout: ChartLayout,
  nextLayout: ChartLayout,
  marksContainer: SVGElement,
  dom: MarkDomIndex,
  tweens: Tween[],
  ghosts: SVGElement[],
  fromSnapshot?: GeometrySnapshot,
): void {
  const prevLines = prevLayout.marks.filter((m): m is LineMark => m.type === 'line');
  const nextLines = nextLayout.marks.filter((m): m is LineMark => m.type === 'line');

  const prevByKey = new Map<string, LineMark>();
  for (const m of prevLines) {
    if (m.key) prevByKey.set(m.key, m);
  }
  const nextByKey = new Map<string, LineMark>();
  for (const m of nextLines) {
    if (m.key) nextByKey.set(m.key, m);
  }

  // Updated series
  for (const [key, next] of nextByKey) {
    const prev = prevByKey.get(key);
    if (!prev) continue;
    const el = dom.any(key);
    if (!el) continue;

    // If interrupted mid-morph, freeze the current path and crossfade
    const snap = fromSnapshot?.get(key);
    if (snap && snap.type === 'line' && !snap.points) {
      // Create ghost carrying the frozen mid-morph path
      const ghost = el.cloneNode(true) as SVGElement;
      ghost.classList.add('oc-ghost');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.setAttribute('pointer-events', 'none');
      ghost.removeAttribute('data-key');
      const ghostPath = ghost.querySelector('path');
      if (ghostPath) ghostPath.setAttribute('d', snap.d);
      marksContainer.appendChild(ghost);
      ghosts.push(ghost);

      tweens.push({
        tweenType: 'line',
        kind: 'exit',
        el: ghost,
        fromPts: next.points, // placeholder, not used for path
        toPts: next.points,
        finalPoints: next.points,
        interpolate: next.interpolate,
        ghost,
        crossfade: true,
        fromOpacity: 1,
        toOpacity: 0,
        pathEl: ghostPath,
      });

      // Fade in the new final path
      tweens.push({
        tweenType: 'line',
        kind: 'enter',
        el,
        fromPts: next.points,
        toPts: next.points,
        finalPoints: next.points,
        interpolate: next.interpolate,
        fromOpacity: 0,
        toOpacity: 1,
        pathEl: resolveLinePathEl(el),
      });
      continue;
    }

    const prevPKs =
      snap?.type === 'line' && snap.pointKeys
        ? snap.pointKeys
        : (prev.pointKeys ?? prev.points.map((_, i) => `${i}`));
    const nextPKs = next.pointKeys ?? next.points.map((_, i) => `${i}`);

    // Check if zero survivors (fully replaced dataset)
    const prevKeySet = new Set(prevPKs);
    const hasSurvivors = nextPKs.some((k) => prevKeySet.has(k));

    // Flat point arrays cannot represent missing-data breaks. Crossfade the
    // canonical paths rather than inventing a segment across absent evidence.
    const hasGaps =
      (prev.path?.match(/M/g)?.length ?? 0) > 1 || (next.path?.match(/M/g)?.length ?? 0) > 1;
    if (!hasSurvivors || hasGaps) {
      // Crossfade: fade out old (ghost), fade in new
      const ghost = renderSingleMark(prev, 0);
      if (ghost) {
        ghost.classList.add('oc-ghost');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.setAttribute('pointer-events', 'none');
        ghost.removeAttribute('data-key');
        marksContainer.appendChild(ghost);
        ghosts.push(ghost);

        tweens.push({
          tweenType: 'line',
          kind: 'exit',
          el: ghost,
          fromPts: prev.points,
          toPts: prev.points,
          finalPoints: prev.points,
          interpolate: prev.interpolate,
          ghost,
          crossfade: true,
          fromOpacity: 1,
          toOpacity: 0,
          pathEl: resolveLinePathEl(ghost),
        });
      }

      // Fade in the new one
      tweens.push({
        tweenType: 'line',
        kind: 'enter',
        el,
        fromPts: next.points,
        toPts: next.points,
        finalPoints: next.points,
        interpolate: next.interpolate,
        fromOpacity: 0,
        toOpacity: 1,
        pathEl: resolveLinePathEl(el),
      });
    } else {
      // Normal morph with point matching
      const [fromPts, toPts] = normalizePointArrays(
        snap?.type === 'line' && snap.points ? snap.points : prev.points,
        next.points,
        prevPKs,
        nextPKs,
      );

      const strokeWidthChanged = prev.strokeWidth !== next.strokeWidth;

      tweens.push({
        tweenType: 'line',
        kind: 'update',
        el,
        fromPts,
        toPts,
        pointKeys: mergeKeyOrder(prevPKs, nextPKs),
        finalPoints: next.points,
        interpolate: next.interpolate,
        pathEl: resolveLinePathEl(el),
        ...(strokeWidthChanged
          ? { fromStrokeWidth: prev.strokeWidth, toStrokeWidth: next.strokeWidth }
          : {}),
      });
    }
  }

  // Entering series (only in next)
  for (const [key, next] of nextByKey) {
    if (prevByKey.has(key)) continue;
    const el = dom.any(key);
    if (!el) continue;

    tweens.push({
      tweenType: 'line',
      kind: 'enter',
      el,
      fromPts: next.points,
      toPts: next.points,
      finalPoints: next.points,
      interpolate: next.interpolate,
      fromOpacity: 0,
      toOpacity: 1,
      pathEl: resolveLinePathEl(el),
    });
  }

  // Exiting series (only in prev)
  for (const [key, prev] of prevByKey) {
    if (nextByKey.has(key)) continue;

    const ghost = renderSingleMark(prev, 0);
    if (!ghost) continue;
    ghost.classList.add('oc-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('pointer-events', 'none');
    ghost.removeAttribute('data-key');
    marksContainer.appendChild(ghost);
    ghosts.push(ghost);

    tweens.push({
      tweenType: 'line',
      kind: 'exit',
      el: ghost,
      fromPts: prev.points,
      toPts: prev.points,
      finalPoints: prev.points,
      interpolate: prev.interpolate,
      ghost,
      pathEl: resolveLinePathEl(ghost),
      fromOpacity: 1,
      toOpacity: 0,
    });
  }
}

// ---------------------------------------------------------------------------
// Area tween building
// ---------------------------------------------------------------------------

/**
 * The compiler may raise highlighted marks in paint order. Compare the bands'
 * geometry at the same observations to find a change in actual stack order.
 */
function hasStackReorder(
  prevByKey: Map<string, AreaMark>,
  nextByKey: Map<string, AreaMark>,
): boolean {
  const boundaries = new Map<string, { from: number; to: number }[]>();
  for (const [key, next] of nextByKey) {
    const prev = prevByKey.get(key);
    if (!prev?.stacked || !next.stacked || !prev.pointKeys || !next.pointKeys) continue;
    const previousY = new Map(
      prev.pointKeys.map((point, index) => [point, areaMidpoint(prev, index)]),
    );
    next.pointKeys.forEach((point, index) => {
      const from = previousY.get(point);
      if (from === undefined) return;
      const values = boundaries.get(point) ?? [];
      values.push({ from, to: areaMidpoint(next, index) });
      boundaries.set(point, values);
    });
  }
  for (const values of boundaries.values()) {
    // The band centers distinguish a zero-height band from its neighbor when
    // they share a baseline. Two coincident centers do not imply a swap.
    values.sort((a, b) => a.from - b.from || a.to - b.to);
    if (values.some(({ to }, index) => index > 0 && values[index - 1].to > to)) return true;
  }
  return false;
}

function areaMidpoint(mark: AreaMark, index: number): number {
  return (mark.bottomPoints[index].y + mark.topPoints[index].y) / 2;
}

function areaFillKind(fill: AreaMark['fill']): 'gradient' | 'reference' | 'color' {
  if (typeof fill !== 'string') return 'gradient';
  return isPaintReference(fill) ? 'reference' : 'color';
}

/** The area renderer also emits a copy of each top stroke and optional dots. */
function areaOverlays(marks: ChartLayout['marks'], stack: AreaMark[]) {
  const tops = new Set(stack.map((mark) => mark.topPoints));
  const positions = new Map<DataRow, Set<string>>();
  for (const area of stack) {
    for (const { datum, x, y } of area.dataPoints ?? []) {
      const coords = positions.get(datum) ?? new Set<string>();
      coords.add(`${x},${y}`);
      positions.set(datum, coords);
    }
  }
  return marks.flatMap((mark, index) => {
    const attached =
      (mark.type === 'line' && tops.has(mark.points)) ||
      (mark.type === 'point' &&
        mark.aria.decorative &&
        positions.get(mark.data)?.has(`${mark.cx},${mark.cy}`));
    return attached ? [{ mark, index }] : [];
  });
}

export function buildAreaTweens(
  prevMarks: ChartLayout['marks'],
  nextMarks: ChartLayout['marks'],
  marksContainer: SVGElement,
  dom: MarkDomIndex,
  tweens: Tween[],
  ghosts: SVGElement[],
  defs: SVGElement | null,
  ghostGradientMap: Map<string, string>,
  markIndexOffset: number,
  fromSnapshot?: GeometrySnapshot,
): void {
  const prevByKey = new Map<string, AreaMark>();
  for (const mark of prevMarks) {
    if (mark.type === 'area' && mark.key) prevByKey.set(mark.key, mark);
  }
  const nextByKey = new Map<string, AreaMark>();
  for (const mark of nextMarks) {
    if (mark.type === 'area' && mark.key) nextByKey.set(mark.key, mark);
  }

  const reordered = hasStackReorder(prevByKey, nextByKey);
  const fading = new Set<string>();
  const outgoing = [...prevByKey].flatMap(([key, prev]) => {
    const next = nextByKey.get(key);
    const snap = fromSnapshot?.get(key);
    const reorder = reordered && prev.stacked === true;
    const crossfade =
      reorder ||
      (next !== undefined &&
        (snap?.type === 'area' ||
          (prev.path.match(/M/g)?.length ?? 0) > 1 ||
          (next.path.match(/M/g)?.length ?? 0) > 1 ||
          !areaPointsSurvive(prev, next)));

    if (next && !crossfade) return [];
    if (next) fading.add(key);
    return [{ prev, snap, reorder, crossfade }];
  });

  const ghostContext = createRenderContext();
  ghostContext.marks.gradientMap = ghostGradientMap;
  const oldStack = reordered ? [...prevByKey.values()].filter((mark) => mark.stacked) : [];
  if (defs) {
    // A surviving gradient can also be ghosted when its path morph is interrupted.
    const crossfadeMarks = outgoing.flatMap(({ prev, crossfade }) => (crossfade ? [prev] : []));
    ghostContext.marks.gradientMap = new Map([
      ...ghostGradientMap,
      ...buildGradientDefs(crossfadeMarks, defs),
    ]);
    if (reordered) ghostContext.marks.patternMap = buildPatternDefs(oldStack, defs);
  }

  let oldStackFade: AreaTween | undefined;
  let newStackFade: AreaTween | undefined;
  // Draw ghosts in the prior paint order. Interpolating reordered boundaries
  // by series would make two bands pass through each other.
  for (const { prev, snap, reorder, crossfade } of outgoing) {
    const frozen =
      snap?.type === 'area' ? { ...prev, path: snap.d, topPath: snap.topD ?? '' } : prev;
    const ghost = renderSingleMark(frozen, 0, ghostContext);
    if (!ghost) continue;
    ghost.classList.add('oc-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('pointer-events', 'none');
    ghost.removeAttribute('data-key');
    ghost.removeAttribute('data-mark-id');
    if (prev.seriesKey) ghost.setAttribute('data-series', prev.seriesKey);
    marksContainer.appendChild(ghost);
    ghosts.push(ghost);
    const tween: AreaTween = {
      tweenType: 'area',
      kind: 'exit',
      el: ghost,
      fromTop: prev.topPoints,
      toTop: prev.topPoints,
      fromBottom: prev.bottomPoints,
      toBottom: prev.bottomPoints,
      finalTopPoints: prev.topPoints,
      finalBottomPoints: prev.bottomPoints,
      interpolate: prev.interpolate,
      hasStroke: !!prev.stroke && !!prev.topPath,
      ghost,
      crossfade,
      fromOpacity: 1,
      toOpacity: 0,
      ...resolveAreaPathEls(ghost),
    };
    if (reorder) oldStackFade ??= tween;
    tweens.push(tween);
  }

  if (oldStackFade) {
    oldStackFade.opacityPeers = [];
    for (const { mark } of areaOverlays(prevMarks, oldStack)) {
      const ghost = renderSingleMark(mark, 0, ghostContext);
      if (!ghost) continue;
      ghost.classList.add('oc-ghost');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.setAttribute('pointer-events', 'none');
      ghost.removeAttribute('data-key');
      ghost.removeAttribute('data-mark-id');
      marksContainer.appendChild(ghost);
      ghosts.push(ghost);
      oldStackFade.opacityPeers.push(ghost);
    }
  }

  for (const [key, next] of nextByKey) {
    const el = dom.any(key);
    if (!el) continue;
    const prev = prevByKey.get(key);
    if (!prev || fading.has(key)) {
      const tween: AreaTween = {
        tweenType: 'area',
        kind: 'enter',
        el,
        fromTop: next.topPoints,
        toTop: next.topPoints,
        fromBottom: next.bottomPoints,
        toBottom: next.bottomPoints,
        finalTopPoints: next.topPoints,
        finalBottomPoints: next.bottomPoints,
        interpolate: next.interpolate,
        hasStroke: !!next.stroke && !!next.topPath,
        fromOpacity: 0,
        toOpacity: 1,
        ...resolveAreaPathEls(el),
      };
      if (reordered && next.stacked) newStackFade ??= tween;
      tweens.push(tween);
      continue;
    }

    const prevPKs = prev.pointKeys ?? prev.topPoints.map((_, i) => `${i}`);
    const nextPKs = next.pointKeys ?? next.topPoints.map((_, i) => `${i}`);
    const [fromTop, toTop] = normalizePointArrays(prev.topPoints, next.topPoints, prevPKs, nextPKs);
    const [fromBottom, toBottom] = normalizePointArrays(
      prev.bottomPoints,
      next.bottomPoints,
      prevPKs,
      nextPKs,
    );

    // The path already has the destination paint. Applying a gradient's old
    // opacity to a translucent solid fill would briefly wash out the plot.
    const tweenFillOpacity =
      prev.fillOpacity !== next.fillOpacity && areaFillKind(prev.fill) === areaFillKind(next.fill);
    const prevStrokeW = prev.strokeWidth ?? 1;
    const nextStrokeW = next.strokeWidth ?? 1;
    const strokeWidthChanged = prevStrokeW !== nextStrokeW;

    tweens.push({
      tweenType: 'area',
      pointKeys: mergeKeyOrder(prevPKs, nextPKs),
      kind: 'update',
      el,
      fromTop,
      toTop,
      fromBottom,
      toBottom,
      finalTopPoints: next.topPoints,
      finalBottomPoints: next.bottomPoints,
      interpolate: next.interpolate,
      hasStroke: !!next.stroke && !!next.topPath,
      ...(tweenFillOpacity
        ? { fromFillOpacity: prev.fillOpacity, toFillOpacity: next.fillOpacity }
        : {}),
      ...(strokeWidthChanged ? { fromStrokeWidth: prevStrokeW, toStrokeWidth: nextStrokeW } : {}),
      ...resolveAreaPathEls(el),
    });
  }

  if (newStackFade) {
    const newStack = [...nextByKey.values()].filter((mark) => mark.stacked);
    const byId = new Map(
      Array.from(
        marksContainer.querySelectorAll<SVGElement>('[data-mark-id]:not(.oc-ghost)'),
        (el) => [el.getAttribute('data-mark-id'), el],
      ),
    );
    newStackFade.opacityPeers = areaOverlays(nextMarks, newStack).flatMap(({ mark, index }) => {
      const el = byId.get(`${mark.type}-${index + markIndexOffset}`);
      return el && el.getAttribute('opacity') !== '0' ? [el] : [];
    });
  }
}

function areaPointsSurvive(prev: AreaMark, next: AreaMark): boolean {
  const previous = new Set(prev.pointKeys ?? prev.topPoints.map((_, i) => `${i}`));
  return (next.pointKeys ?? next.topPoints.map((_, i) => `${i}`)).some((key) => previous.has(key));
}

// ---------------------------------------------------------------------------
// Arc tween building (pie/donut slices)
// ---------------------------------------------------------------------------

/** Angle/radius geometry lifted off an arc mark for interpolation. */
function arcGeomFromMark(m: ArcMark): ArcGeom {
  return {
    startAngle: m.startAngle,
    endAngle: m.endAngle,
    innerRadius: m.innerRadius,
    outerRadius: m.outerRadius,
  };
}

export function buildArcTweens(
  prevLayout: ChartLayout,
  nextLayout: ChartLayout,
  marksContainer: SVGElement,
  dom: MarkDomIndex,
  tweens: Tween[],
  ghosts: SVGElement[],
  ghostGradientMap: Map<string, string>,
  fromSnapshot?: GeometrySnapshot,
): void {
  const prevArcs = prevLayout.marks.filter((m): m is ArcMark => m.type === 'arc');
  const nextArcs = nextLayout.marks.filter((m): m is ArcMark => m.type === 'arc');

  const prevByKey = new Map<string, ArcMark>();
  for (const m of prevArcs) {
    if (m.key) prevByKey.set(m.key, m);
  }
  const nextByKey = new Map<string, ArcMark>();
  for (const m of nextArcs) {
    if (m.key) nextByKey.set(m.key, m);
  }

  // Updated: interpolate angles/radii; the path is rebuilt per frame.
  for (const [key, next] of nextByKey) {
    const prev = prevByKey.get(key);
    if (!prev) continue;
    const el = dom.any(key);
    if (!el) continue;

    let fromGeom = arcGeomFromMark(prev);
    let fromCenter = prev.center;
    const snap = fromSnapshot?.get(key);
    if (snap && snap.type === 'arc') {
      fromGeom = {
        startAngle: snap.startAngle,
        endAngle: snap.endAngle,
        innerRadius: snap.innerRadius,
        outerRadius: snap.outerRadius,
      };
      fromCenter = { x: snap.cx, y: snap.cy };
    }

    tweens.push({
      tweenType: 'arc',
      kind: 'update',
      el,
      from: fromGeom,
      to: arcGeomFromMark(next),
      fromCenter,
      toCenter: next.center,
      mark: next,
    });
  }

  // Entered: grow from a zero-width sweep at the slice's own start angle.
  for (const [key, next] of nextByKey) {
    if (prevByKey.has(key)) continue;
    const el = dom.any(key);
    if (!el) continue;

    tweens.push({
      tweenType: 'arc',
      kind: 'enter',
      el,
      from: { ...arcGeomFromMark(next), endAngle: next.startAngle },
      to: arcGeomFromMark(next),
      fromCenter: next.center,
      toCenter: next.center,
      mark: next,
      fromOpacity: 0,
      toOpacity: 1,
    });
  }

  // Exited: ghost collapses its sweep to the midpoint angle and fades out.
  for (const [key, prev] of prevByKey) {
    if (nextByKey.has(key)) continue;
    const ghostMark = resolveGhostGradientFill(prev, ghostGradientMap);
    const ghost = renderSingleMark(ghostMark, 0);
    if (!ghost) continue;
    ghost.classList.add('oc-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('pointer-events', 'none');
    ghost.removeAttribute('data-key');
    marksContainer.appendChild(ghost);
    ghosts.push(ghost);

    const mid = (prev.startAngle + prev.endAngle) / 2;
    tweens.push({
      tweenType: 'arc',
      kind: 'exit',
      el: ghost,
      from: arcGeomFromMark(prev),
      to: { ...arcGeomFromMark(prev), startAngle: mid, endAngle: mid },
      fromCenter: prev.center,
      toCenter: prev.center,
      mark: prev,
      ghost,
      fromOpacity: 1,
      toOpacity: 0,
    });
  }
}

// ---------------------------------------------------------------------------
// Point tween building (scatter/dot/line overlay circle marks)
// ---------------------------------------------------------------------------

export function buildPointTweens(
  prevLayout: ChartLayout,
  nextLayout: ChartLayout,
  marksContainer: SVGElement,
  dom: MarkDomIndex,
  tweens: Tween[],
  ghosts: SVGElement[],
  ghostGradientMap: Map<string, string>,
  fromSnapshot?: GeometrySnapshot,
): void {
  const prevPoints = prevLayout.marks.filter((m): m is PointMark => m.type === 'point');
  const nextPoints = nextLayout.marks.filter((m): m is PointMark => m.type === 'point');

  const prevByKey = new Map<string, PointMark>();
  for (const m of prevPoints) {
    if (m.key) prevByKey.set(m.key, m);
  }
  const nextByKey = new Map<string, PointMark>();
  for (const m of nextPoints) {
    if (m.key) nextByKey.set(m.key, m);
  }

  // Updated points: tween cx/cy/r
  for (const [key, next] of nextByKey) {
    const prev = prevByKey.get(key);
    if (!prev) continue;
    const el = dom.point(key);
    if (!el) continue;

    // Read the element's current opacity attribute (NOT style.opacity)
    // to detect suppressed points (opacity="0" set by renderer for endpoint markers)
    const renderedOpacity = el.getAttribute('opacity');
    const isSuppressed = renderedOpacity === '0';

    // Retarget from snapshot if interrupted
    let fromCx = prev.cx;
    let fromCy = prev.cy;
    let fromR = prev.r !== next.r ? prev.r : undefined;
    const snap = fromSnapshot?.get(key);
    if (snap && snap.type === 'point') {
      fromCx = snap.cx;
      fromCy = snap.cy;
      if (snap.r !== undefined && snap.r !== next.r) {
        fromR = snap.r;
      }
    }

    tweens.push({
      tweenType: 'point',
      kind: 'update',
      el,
      fromCx,
      fromCy,
      toCx: next.cx,
      toCy: next.cy,
      fromR: fromR,
      toR: fromR !== undefined ? next.r : undefined,
      // Do NOT tween opacity for updated points - preserve renderer state
      suppressedOpacity: isSuppressed ? '0' : undefined,
    });
  }

  // Entering points: fade in
  for (const [key, next] of nextByKey) {
    if (prevByKey.has(key)) continue;
    const el = dom.point(key);
    if (!el) continue;

    // Read rendered opacity for the final value
    const renderedOpacity = el.getAttribute('opacity');
    const targetOpacity = renderedOpacity != null ? Number(renderedOpacity) : 1;

    tweens.push({
      tweenType: 'point',
      kind: 'enter',
      el,
      fromCx: next.cx,
      fromCy: next.cy,
      toCx: next.cx,
      toCy: next.cy,
      fromOpacity: 0,
      toOpacity: targetOpacity,
      suppressedOpacity: renderedOpacity === '0' ? '0' : undefined,
    });
  }

  // Exiting points: ghost fade out
  for (const [key, prev] of prevByKey) {
    if (nextByKey.has(key)) continue;

    const ghostMark = resolveGhostGradientFill(prev, ghostGradientMap);
    const ghost = renderSingleMark(ghostMark, 0);
    if (!ghost) continue;
    ghost.classList.add('oc-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('pointer-events', 'none');
    ghost.removeAttribute('data-key');
    marksContainer.appendChild(ghost);
    ghosts.push(ghost);

    tweens.push({
      tweenType: 'point',
      kind: 'exit',
      el: ghost,
      fromCx: prev.cx,
      fromCy: prev.cy,
      toCx: prev.cx,
      toCy: prev.cy,
      ghost,
      fromOpacity: 1,
      toOpacity: 0,
    });
  }
}

// ---------------------------------------------------------------------------
// Rule tween building
// ---------------------------------------------------------------------------

export function buildRuleTweens(
  prevLayout: ChartLayout,
  nextLayout: ChartLayout,
  marksContainer: SVGElement,
  dom: MarkDomIndex,
  tweens: Tween[],
  ghosts: SVGElement[],
  fromSnapshot?: GeometrySnapshot,
): void {
  const prevRules = prevLayout.marks.filter((m): m is RuleMarkLayout => m.type === 'rule');
  const nextRules = nextLayout.marks.filter((m): m is RuleMarkLayout => m.type === 'rule');

  const prevByKey = new Map<string, RuleMarkLayout>();
  for (const m of prevRules) {
    if (m.key) prevByKey.set(m.key, m);
  }
  const nextByKey = new Map<string, RuleMarkLayout>();
  for (const m of nextRules) {
    if (m.key) nextByKey.set(m.key, m);
  }

  // Updated
  for (const [key, next] of nextByKey) {
    const prev = prevByKey.get(key);
    if (!prev) continue;
    const el = dom.rule(key);
    if (!el) continue;

    let fromX1 = prev.x1;
    let fromY1 = prev.y1;
    let fromX2 = prev.x2;
    let fromY2 = prev.y2;
    const snap = fromSnapshot?.get(key);
    if (snap && snap.type === 'rule') {
      fromX1 = snap.x1;
      fromY1 = snap.y1;
      fromX2 = snap.x2;
      fromY2 = snap.y2;
    }

    tweens.push({
      tweenType: 'rule',
      kind: 'update',
      el,
      fromX1,
      fromY1,
      fromX2,
      fromY2,
      toX1: next.x1,
      toY1: next.y1,
      toX2: next.x2,
      toY2: next.y2,
      lineEl: resolveLineElement(el),
    });
  }

  // Entering
  for (const [key, next] of nextByKey) {
    if (prevByKey.has(key)) continue;
    const el = dom.rule(key);
    if (!el) continue;
    tweens.push({
      tweenType: 'rule',
      kind: 'enter',
      el,
      fromX1: next.x1,
      fromY1: next.y1,
      fromX2: next.x2,
      fromY2: next.y2,
      toX1: next.x1,
      toY1: next.y1,
      toX2: next.x2,
      toY2: next.y2,
      fromOpacity: 0,
      toOpacity: 1,
      lineEl: resolveLineElement(el),
    });
  }

  // Exiting
  for (const [key, prev] of prevByKey) {
    if (nextByKey.has(key)) continue;
    const ghost = renderSingleMark(prev, 0);
    if (!ghost) continue;
    ghost.classList.add('oc-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('pointer-events', 'none');
    ghost.removeAttribute('data-key');
    marksContainer.appendChild(ghost);
    ghosts.push(ghost);
    tweens.push({
      tweenType: 'rule',
      kind: 'exit',
      el: ghost,
      fromX1: prev.x1,
      fromY1: prev.y1,
      fromX2: prev.x2,
      fromY2: prev.y2,
      toX1: prev.x1,
      toY1: prev.y1,
      toX2: prev.x2,
      toY2: prev.y2,
      ghost,
      fromOpacity: 1,
      toOpacity: 0,
      lineEl: resolveLineElement(ghost),
    });
  }
}

// ---------------------------------------------------------------------------
// Tick tween building
// ---------------------------------------------------------------------------

export function buildTickTweens(
  prevLayout: ChartLayout,
  nextLayout: ChartLayout,
  marksContainer: SVGElement,
  dom: MarkDomIndex,
  tweens: Tween[],
  ghosts: SVGElement[],
  fromSnapshot?: GeometrySnapshot,
): void {
  const prevTicks = prevLayout.marks.filter((m): m is TickMarkLayout => m.type === 'tick');
  const nextTicks = nextLayout.marks.filter((m): m is TickMarkLayout => m.type === 'tick');

  const prevByKey = new Map<string, TickMarkLayout>();
  for (const m of prevTicks) {
    if (m.key) prevByKey.set(m.key, m);
  }
  const nextByKey = new Map<string, TickMarkLayout>();
  for (const m of nextTicks) {
    if (m.key) nextByKey.set(m.key, m);
  }

  function tickEndpoints(t: TickMarkLayout) {
    const half = t.length / 2;
    if (t.orient === 'vertical') {
      return { x1: t.x, y1: t.y - half, x2: t.x, y2: t.y + half };
    }
    return { x1: t.x - half, y1: t.y, x2: t.x + half, y2: t.y };
  }

  // Updated
  for (const [key, next] of nextByKey) {
    const prev = prevByKey.get(key);
    if (!prev) continue;
    const el = dom.tick(key);
    if (!el) continue;
    let pEnd = tickEndpoints(prev);
    const nEnd = tickEndpoints(next);
    const snap = fromSnapshot?.get(key);
    if (snap && snap.type === 'tick') {
      pEnd = { x1: snap.x1, y1: snap.y1, x2: snap.x2, y2: snap.y2 };
    }
    tweens.push({
      tweenType: 'tick',
      kind: 'update',
      el,
      fromX1: pEnd.x1,
      fromY1: pEnd.y1,
      fromX2: pEnd.x2,
      fromY2: pEnd.y2,
      toX1: nEnd.x1,
      toY1: nEnd.y1,
      toX2: nEnd.x2,
      toY2: nEnd.y2,
      lineEl: resolveLineElement(el),
    });
  }

  // Entering
  for (const [key, next] of nextByKey) {
    if (prevByKey.has(key)) continue;
    const el = dom.tick(key);
    if (!el) continue;
    const nEnd = tickEndpoints(next);
    tweens.push({
      tweenType: 'tick',
      kind: 'enter',
      el,
      fromX1: nEnd.x1,
      fromY1: nEnd.y1,
      fromX2: nEnd.x2,
      fromY2: nEnd.y2,
      toX1: nEnd.x1,
      toY1: nEnd.y1,
      toX2: nEnd.x2,
      toY2: nEnd.y2,
      fromOpacity: 0,
      toOpacity: 1,
      lineEl: resolveLineElement(el),
    });
  }

  // Exiting
  for (const [key, prev] of prevByKey) {
    if (nextByKey.has(key)) continue;
    const ghost = renderSingleMark(prev, 0);
    if (!ghost) continue;
    ghost.classList.add('oc-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('pointer-events', 'none');
    ghost.removeAttribute('data-key');
    marksContainer.appendChild(ghost);
    ghosts.push(ghost);
    const pEnd = tickEndpoints(prev);
    tweens.push({
      tweenType: 'tick',
      kind: 'exit',
      el: ghost,
      fromX1: pEnd.x1,
      fromY1: pEnd.y1,
      fromX2: pEnd.x2,
      fromY2: pEnd.y2,
      toX1: pEnd.x1,
      toY1: pEnd.y1,
      toX2: pEnd.x2,
      toY2: pEnd.y2,
      ghost,
      fromOpacity: 1,
      toOpacity: 0,
      lineEl: resolveLineElement(ghost),
    });
  }
}

// ---------------------------------------------------------------------------
// Text mark tween building
// ---------------------------------------------------------------------------

export function buildTextMarkTweens(
  prevLayout: ChartLayout,
  nextLayout: ChartLayout,
  marksContainer: SVGElement,
  dom: MarkDomIndex,
  tweens: Tween[],
  ghosts: SVGElement[],
  fromSnapshot?: GeometrySnapshot,
): void {
  const prevTexts = prevLayout.marks.filter((m): m is TextMarkLayout => m.type === 'textMark');
  const nextTexts = nextLayout.marks.filter((m): m is TextMarkLayout => m.type === 'textMark');

  const prevByKey = new Map<string, TextMarkLayout>();
  for (const m of prevTexts) {
    if (m.key) prevByKey.set(m.key, m);
  }
  const nextByKey = new Map<string, TextMarkLayout>();
  for (const m of nextTexts) {
    if (m.key) nextByKey.set(m.key, m);
  }

  // Updated
  for (const [key, next] of nextByKey) {
    const prev = prevByKey.get(key);
    if (!prev) continue;
    const el = dom.text(key);
    if (!el) continue;

    let fromX = prev.x;
    let fromY = prev.y;
    const snap = fromSnapshot?.get(key);
    if (snap && snap.type === 'textMark') {
      fromX = snap.x;
      fromY = snap.y;
    }

    tweens.push({
      tweenType: 'textMark',
      kind: 'update',
      el,
      fromX,
      fromY,
      toX: next.x,
      toY: next.y,
    });
  }

  // Entering
  for (const [key, next] of nextByKey) {
    if (prevByKey.has(key)) continue;
    const el = dom.text(key);
    if (!el) continue;
    tweens.push({
      tweenType: 'textMark',
      kind: 'enter',
      el,
      fromX: next.x,
      fromY: next.y,
      toX: next.x,
      toY: next.y,
      fromOpacity: 0,
      toOpacity: 1,
    });
  }

  // Exiting
  for (const [key, prev] of prevByKey) {
    if (nextByKey.has(key)) continue;
    const ghost = renderSingleMark(prev, 0);
    if (!ghost) continue;
    ghost.classList.add('oc-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('pointer-events', 'none');
    ghost.removeAttribute('data-key');
    marksContainer.appendChild(ghost);
    ghosts.push(ghost);
    tweens.push({
      tweenType: 'textMark',
      kind: 'exit',
      el: ghost,
      fromX: prev.x,
      fromY: prev.y,
      toX: prev.x,
      toY: prev.y,
      ghost,
      fromOpacity: 1,
      toOpacity: 0,
    });
  }
}

import { sampleMotion } from '@opendata-ai/openchart-core';
import { buildArcPath } from '@opendata-ai/openchart-engine';
import { interpolateAnnotationGeometry } from '@opendata-ai/openchart-engine/internal';
import { syncNoteTargetGeometry } from '../a11y/graphic-root';
import { updateAnnotationGeometry } from '../renderers/annotations';
import { underRange } from '../renderers/range-layer';

import {
  applyCanvasGridlinesState,
  applyCanvasPointsState,
  enterMotionPhase,
  snapCanvasGridlinesToFinal,
  snapCanvasPointsToFinal,
} from './canvas-tweens';
import {
  applyAreaPaths,
  applyFillOpacityToElement,
  applyGeomToElement,
  applyLinePath,
  interpolatePoints,
  lerpGeom,
  resolveRectShapeElement,
} from './interpolate';
import type { ArcGeom, ArcTween, RuleTween, TickTween, TransitionClock, Tween } from './types';

// ---------------------------------------------------------------------------
// Arc helpers (shared by the per-frame step and the final snap)
// ---------------------------------------------------------------------------

/** Lerp arc angle/radius geometry. */
export function lerpArcGeom(from: ArcGeom, to: ArcGeom, t: number): ArcGeom {
  return {
    startAngle: from.startAngle + (to.startAngle - from.startAngle) * t,
    endAngle: from.endAngle + (to.endAngle - from.endAngle) * t,
    innerRadius: from.innerRadius + (to.innerRadius - from.innerRadius) * t,
    outerRadius: from.outerRadius + (to.outerRadius - from.outerRadius) * t,
  };
}

/** Write an interpolated arc state onto the mark group's path + transform. */
function applyArcState(tw: ArcTween, eased: number): void {
  const geom = lerpArcGeom(tw.from, tw.to, eased);
  const pathEl = tw.el.tagName === 'path' ? tw.el : tw.el.querySelector('path');
  pathEl?.setAttribute('d', buildArcPath(geom));
  if (tw.fromCenter.x !== tw.toCenter.x || tw.fromCenter.y !== tw.toCenter.y) {
    const cx = tw.fromCenter.x + (tw.toCenter.x - tw.fromCenter.x) * eased;
    const cy = tw.fromCenter.y + (tw.toCenter.y - tw.fromCenter.y) * eased;
    tw.el.setAttribute('transform', `translate(${cx},${cy})`);
  }
}

/** Get the data-key for a tween's element (used for snapshot keying). */
export function getKeyForTween(tw: Tween): string | null {
  // Canvas points are keyed per-point inside the record, not per-element.
  if (tw.tweenType === 'canvasPoints' || tw.tweenType === 'canvasGridlines') return null;
  if ('ghost' in tw && tw.ghost) return null; // ghosts don't carry keys
  return tw.el.getAttribute('data-key');
}

// ---------------------------------------------------------------------------
// Tween state application (shared across all tween types)
// ---------------------------------------------------------------------------

export function resolveLineElement(el: SVGElement): SVGElement {
  return el.tagName === 'line' ? el : ((el.querySelector('line') as SVGElement) ?? el);
}

/**
 * Resolve a rule/tick tween's `<line>` element, preferring the cached value
 * stamped on the tween at construction time. Both the per-frame step and the
 * final snap go through this so they can never resolve to different nodes.
 */
function resolveTweenLineElement(tw: RuleTween | TickTween): SVGElement {
  return tw.lineEl ?? resolveLineElement(tw.el);
}

/** Sample the shared phase used by marks and their attached labels. */
export function transitionProgress(
  phase: 'enter' | 'exit' | 'update',
  elapsed: number,
  clock: TransitionClock,
): number {
  if (phase === 'exit') return sampleMotion(clock.exit, elapsed).position;
  if (phase === 'enter')
    return sampleMotion(enterMotionPhase(clock.update, clock.enterMs), elapsed - clock.enterDelayMs)
      .position;
  return sampleMotion(clock.update, elapsed - clock.updateDelayMs).position;
}

export function applyTweenState(tw: Tween, elapsed: number, clock: TransitionClock): void {
  // Canvas points carry all three phases in one record and have no element for
  // the shared geometry/opacity steps below to write to, so they short-circuit.
  if (tw.tweenType === 'canvasPoints') {
    applyCanvasPointsState(tw, elapsed, clock);
    return;
  }
  if (tw.tweenType === 'canvasGridlines') {
    applyCanvasGridlinesState(tw, elapsed, clock);
    return;
  }

  // sampleMotion clamps every curve to [0, 1], so update and exit-ghost
  // geometry never leaves [from, to] even on an overshooting ease.
  // Removal ghosts run on the exit clock from 0; survivors wait out the exit
  // (`clock.updateDelayMs`); enters and crossfading ghosts share the enter
  // window, so a crossfade's two paths cross over with no gap between them.
  const phase = 'crossfade' in tw && tw.crossfade ? 'enter' : tw.kind;
  const eased = transitionProgress(phase, elapsed, clock);

  switch (tw.tweenType) {
    case 'rect': {
      const geom = lerpGeom(tw.from, tw.to, eased);
      applyGeomToElement(tw.el, geom, tw.mark, tw.shapeEl, tw.cornerScratch);
      if (tw.fromFillOpacity !== undefined && tw.toFillOpacity !== undefined) {
        applyFillOpacityToElement(
          tw.shapeEl ?? resolveRectShapeElement(tw.el),
          tw.fromFillOpacity + (tw.toFillOpacity - tw.fromFillOpacity) * eased,
        );
      }
      break;
    }
    case 'line': {
      // Enter/exit are opacity-only: retain gaps and frozen interrupted paths.
      if (tw.kind !== 'update') break;
      tw.ptsBuffer = interpolatePoints(tw.fromPts, tw.toPts, eased, tw.ptsBuffer);
      applyLinePath(tw.el, tw.ptsBuffer, tw.interpolate, tw.pathEl);
      if (tw.fromStrokeWidth !== undefined && tw.toStrokeWidth !== undefined && tw.pathEl) {
        tw.pathEl.setAttribute(
          'stroke-width',
          String(tw.fromStrokeWidth + (tw.toStrokeWidth - tw.fromStrokeWidth) * eased),
        );
      }
      break;
    }
    case 'areaGhost':
      break;
    case 'area': {
      if (tw.kind !== 'update') break;
      tw.topBuffer = interpolatePoints(tw.fromTop, tw.toTop, eased, tw.topBuffer);
      tw.bottomBuffer = interpolatePoints(tw.fromBottom, tw.toBottom, eased, tw.bottomBuffer);
      applyAreaPaths(
        tw.el,
        tw.topBuffer,
        tw.bottomBuffer,
        tw.interpolate,
        tw.hasStroke,
        tw.fillPathEl,
        tw.topPathEl,
      );
      if (tw.fromFillOpacity !== undefined && tw.toFillOpacity !== undefined && tw.fillPathEl) {
        applyFillOpacityToElement(
          tw.fillPathEl,
          tw.fromFillOpacity + (tw.toFillOpacity - tw.fromFillOpacity) * eased,
        );
      }
      if (tw.fromStrokeWidth !== undefined && tw.toStrokeWidth !== undefined && tw.topPathEl) {
        tw.topPathEl.setAttribute(
          'stroke-width',
          String(tw.fromStrokeWidth + (tw.toStrokeWidth - tw.fromStrokeWidth) * eased),
        );
      }
      break;
    }
    case 'arc': {
      applyArcState(tw, eased);
      break;
    }
    case 'point': {
      const cx = tw.fromCx + (tw.toCx - tw.fromCx) * eased;
      const cy = tw.fromCy + (tw.toCy - tw.fromCy) * eased;
      tw.el.setAttribute('cx', String(cx));
      tw.el.setAttribute('cy', String(cy));
      if (tw.fromR !== undefined && tw.toR !== undefined) {
        const r = tw.fromR + (tw.toR - tw.fromR) * eased;
        tw.el.setAttribute('r', String(r));
      }
      break;
    }
    case 'rule':
    case 'tick': {
      const lineEl = resolveTweenLineElement(tw);
      lineEl.setAttribute('x1', String(tw.fromX1 + (tw.toX1 - tw.fromX1) * eased));
      lineEl.setAttribute('y1', String(tw.fromY1 + (tw.toY1 - tw.fromY1) * eased));
      lineEl.setAttribute('x2', String(tw.fromX2 + (tw.toX2 - tw.fromX2) * eased));
      lineEl.setAttribute('y2', String(tw.fromY2 + (tw.toY2 - tw.fromY2) * eased));
      break;
    }
    case 'textMark': {
      const x = tw.fromX + (tw.toX - tw.fromX) * eased;
      const y = tw.fromY + (tw.toY - tw.fromY) * eased;
      tw.el.setAttribute('x', String(x));
      tw.el.setAttribute('y', String(y));
      break;
    }
    case 'axisTick': {
      if (tw.crossfade) {
        // Crossfade: only tween opacity, don't move
        break;
      }
      const pos = tw.fromPos + (tw.toPos - tw.fromPos) * eased;
      if (tw.posAttr === 'x') {
        tw.el.setAttribute('x', String(pos));
      } else {
        tw.el.setAttribute('y', String(pos));
      }
      break;
    }
    case 'gridline': {
      const pos = tw.fromPos + (tw.toPos - tw.fromPos) * eased;
      if (tw.orientation === 'y') {
        // Horizontal gridline: y1 and y2 share the same position
        tw.el.setAttribute('y1', String(pos));
        tw.el.setAttribute('y2', String(pos));
      } else {
        // Vertical gridline: x1 and x2 share the same position
        tw.el.setAttribute('x1', String(pos));
        tw.el.setAttribute('x2', String(pos));
      }
      break;
    }
    case 'color': {
      tw.el.setAttribute(tw.attr, tw.interpolator(eased));
      break;
    }
    case 'annotation': {
      if (tw.before && tw.after) {
        updateAnnotationGeometry(
          tw.el,
          interpolateAnnotationGeometry(tw.before, tw.after, eased),
          tw.background,
        );
      } else if (tw.kind === 'enter') {
        // Subtle 6px upward settle paired with opacity fade so entering callouts
        // glide into place organically instead of popping flatly.
        const dy = (1 - eased) * 6;
        if (dy > 0.05) {
          tw.el.setAttribute('transform', `translate(0,${dy.toFixed(2)})`);
        } else {
          tw.el.removeAttribute('transform');
        }
        syncNoteTargetGeometry(tw.el);
      }
      break;
    }
    default:
      tw satisfies never;
  }

  // Apply opacity interpolation if defined
  if (tw.fromOpacity !== undefined && tw.toOpacity !== undefined) {
    const opacity = String(tw.fromOpacity + (tw.toOpacity - tw.fromOpacity) * eased);
    tw.el.style.opacity = opacity;
    if (tw.tweenType === 'annotation') syncRangeEntrance(tw.el);
    if (tw.tweenType === 'area' && tw.opacityPeers) {
      for (const el of tw.opacityPeers) el.style.opacity = opacity;
    }
  }
}

export function snapTweenToFinal(tw: Tween): void {
  // No element; the shared opacity/suppressed-point steps below would throw.
  if (tw.tweenType === 'canvasPoints') {
    snapCanvasPointsToFinal(tw);
    return;
  }
  if (tw.tweenType === 'canvasGridlines') {
    snapCanvasGridlinesToFinal(tw);
    return;
  }

  switch (tw.tweenType) {
    case 'rect':
      applyGeomToElement(tw.el, tw.to, tw.mark, tw.shapeEl, tw.cornerScratch);
      if (tw.toFillOpacity !== undefined) {
        // Land on the mark's own value, so a bar that lost its color grouping
        // ends with no attribute rather than a literal fill-opacity="1".
        applyFillOpacityToElement(
          tw.shapeEl ?? resolveRectShapeElement(tw.el),
          tw.mark.fillOpacity,
        );
      }
      break;
    case 'line':
      if (tw.kind !== 'update') break;
      applyLinePath(tw.el, tw.toPts, tw.interpolate, tw.pathEl);
      if (tw.toStrokeWidth !== undefined && tw.pathEl) {
        tw.pathEl.setAttribute('stroke-width', String(tw.toStrokeWidth));
      }
      break;
    case 'areaGhost':
      break;
    case 'area':
      if (tw.kind !== 'update') break;
      applyAreaPaths(
        tw.el,
        tw.toTop,
        tw.toBottom,
        tw.interpolate,
        tw.hasStroke,
        tw.fillPathEl,
        tw.topPathEl,
      );
      if (tw.toFillOpacity !== undefined && tw.fillPathEl) {
        applyFillOpacityToElement(tw.fillPathEl, tw.toFillOpacity);
      }
      if (tw.toStrokeWidth !== undefined && tw.topPathEl) {
        tw.topPathEl.setAttribute('stroke-width', String(tw.toStrokeWidth));
      }
      break;
    case 'arc': {
      // Snap to the engine's exact rendered path (not a rebuilt one) so the
      // DOM round-trips to what render() produced. Ghosts are removed anyway.
      const pathEl = tw.el.tagName === 'path' ? tw.el : tw.el.querySelector('path');
      pathEl?.setAttribute('d', tw.mark.path);
      tw.el.setAttribute('transform', `translate(${tw.toCenter.x},${tw.toCenter.y})`);
      break;
    }
    case 'point':
      tw.el.setAttribute('cx', String(tw.toCx));
      tw.el.setAttribute('cy', String(tw.toCy));
      if (tw.toR !== undefined) {
        tw.el.setAttribute('r', String(tw.toR));
      }
      break;
    case 'rule':
    case 'tick': {
      const lineEl = resolveTweenLineElement(tw);
      lineEl.setAttribute('x1', String(tw.toX1));
      lineEl.setAttribute('y1', String(tw.toY1));
      lineEl.setAttribute('x2', String(tw.toX2));
      lineEl.setAttribute('y2', String(tw.toY2));
      break;
    }
    case 'textMark':
      tw.el.setAttribute('x', String(tw.toX));
      tw.el.setAttribute('y', String(tw.toY));
      break;
    case 'axisTick':
      if (!tw.crossfade) {
        if (tw.posAttr === 'x') {
          tw.el.setAttribute('x', String(tw.toPos));
        } else {
          tw.el.setAttribute('y', String(tw.toPos));
        }
      }
      break;
    case 'gridline':
      if (tw.orientation === 'y') {
        tw.el.setAttribute('y1', String(tw.toPos));
        tw.el.setAttribute('y2', String(tw.toPos));
      } else {
        tw.el.setAttribute('x1', String(tw.toPos));
        tw.el.setAttribute('x2', String(tw.toPos));
      }
      break;
    case 'color':
      tw.el.setAttribute(tw.attr, tw.to);
      break;
    case 'annotation':
      tw.el.removeAttribute('transform');
      if (tw.after) updateAnnotationGeometry(tw.el, tw.after, tw.background);
      else syncNoteTargetGeometry(tw.el);
      break;
    default:
      tw satisfies never;
  }

  if (tw.toOpacity !== undefined) {
    tw.el.style.opacity = String(tw.toOpacity);
    if (tw.tweenType === 'annotation') syncRangeEntrance(tw.el);
    if (tw.tweenType === 'area' && tw.opacityPeers) {
      for (const el of tw.opacityPeers) el.style.opacity = '';
    }
  }

  // Restore suppressed-point opacity
  if (tw.tweenType === 'point' && tw.suppressedOpacity !== undefined) {
    tw.el.setAttribute('opacity', tw.suppressedOpacity);
  }
}

/** The rectangle and label share the same entrance, even across SVG groups. */
function syncRangeEntrance(group: SVGElement) {
  const rect = underRange(group);
  if (!rect) return;
  rect.style.opacity = group.style.opacity;
  const transform = group.getAttribute('transform');
  if (transform === null) rect.removeAttribute('transform');
  else rect.setAttribute('transform', transform);
}

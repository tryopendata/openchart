/**
 * The plots an update matches marks in. Facet panels repeat mark keys and clip their marks, so
 * each panel is matched, tweened and ghosted on its own; any other chart is one scope.
 */
import { type ChartLayout, isGradientDef } from '@opendata-ai/openchart-core';
import { buildGradientDefs } from '../gradient-utils';
import { buildCanvasPointsTween } from './canvas-tweens';
import { buildColorTweens } from './chrome-tweens';
import { buildMarkDomIndex, type MarkDomIndex } from './dom-index';
import {
  buildArcTweens,
  buildAreaTweens,
  buildLineTweens,
  buildPointTweens,
  buildRectTweens,
  buildRuleTweens,
  buildTextMarkTweens,
  buildTickTweens,
} from './svg-tweens';
import type { CanvasLayerLike, GeometrySnapshot, Tween } from './types';

/** One set of marks whose keys are unique, before and after an update. */
export interface MarkScope {
  /** The panel's facet value. Undefined for a chart without panels. */
  facetKey?: string;
  /** Holds the marks and their labels. */
  root: SVGElement;
  /** The marks group, which also takes the ghosts. */
  container: SVGElement;
  /** Built once: the transition owns the DOM until it completes, and ghosts carry no data-key. */
  dom: MarkDomIndex;
  /** The figure layouts with only this scope's marks. */
  prev: ChartLayout;
  next: ChartLayout;
  /** Marks of the earlier panels, which figure-level mark ids count. */
  markIndexOffset: number;
  fromSnapshot?: GeometrySnapshot;
  tweens: Tween[];
}

/**
 * Pair the marks of both layouts plot by plot. A panel the update removes has no scope, so its
 * marks go with it instead of fading over another panel's data.
 */
export function buildMarkScopes(
  svg: SVGSVGElement,
  marksContainer: SVGElement,
  prev: ChartLayout,
  next: ChartLayout,
  fromSnapshot?: GeometrySnapshot,
): MarkScope[] {
  if (!next.facet)
    return [
      {
        root: svg,
        container: marksContainer,
        dom: buildMarkDomIndex(marksContainer),
        prev,
        next,
        markIndexOffset: 0,
        fromSnapshot,
        tweens: [],
      },
    ];
  const roots = new Map(
    Array.from(svg.querySelectorAll<SVGElement>('.oc-facet-panel'), (root) => [
      root.getAttribute('data-facet'),
      root,
    ]),
  );
  const previous = new Map(prev.facet?.panels.map(({ key, marks }) => [key, marks]));
  let markIndexOffset = 0;
  return next.facet.panels.flatMap(({ key, marks }) => {
    const offset = markIndexOffset;
    markIndexOffset += marks.length;
    const root = roots.get(key);
    const container = root?.querySelector<SVGElement>('.oc-marks');
    if (!root || !container) return [];
    return [
      {
        facetKey: key,
        root,
        container,
        dom: buildMarkDomIndex(container),
        prev: { ...prev, marks: previous.get(key) ?? [] },
        next: { ...next, marks },
        markIndexOffset: offset,
        fromSnapshot: fromSnapshot?.panels?.get(key),
        tweens: [],
      },
    ];
  });
}

/** Give the new SVG the gradients of exiting marks, so their ghosts' fills resolve. */
function ghostGradients({ prev, next }: MarkScope, defs: SVGElement | null): Map<string, string> {
  const kept = new Set(next.marks.map(({ key }) => key));
  const marks = prev.marks.filter(
    (mark) => mark.key && !kept.has(mark.key) && 'fill' in mark && isGradientDef(mark.fill),
  );
  return defs && marks.length > 0
    ? buildGradientDefs(marks as Array<{ fill?: unknown }>, defs)
    : new Map();
}

/** Fill `scope.tweens` with every mark tween, and append the ghosts of exiting marks. */
export function buildMarkTweens(
  scope: MarkScope,
  ghosts: SVGElement[],
  defs: SVGElement | null,
  canvas?: CanvasLayerLike,
): void {
  const { container, dom, prev, next, tweens, fromSnapshot } = scope;
  const gradients = ghostGradients(scope, defs);
  buildRectTweens(prev, next, container, dom, tweens, ghosts, gradients, fromSnapshot);
  buildAreaTweens({
    prevMarks: prev.marks,
    nextMarks: next.marks,
    marksContainer: container,
    dom,
    tweens,
    ghosts,
    defs,
    ghostGradientMap: gradients,
    markIndexOffset: scope.markIndexOffset,
    fromSnapshot,
  });
  const areaPeers = new Set(
    tweens.flatMap((tw) =>
      tw.tweenType === 'area' && tw.kind === 'enter' ? (tw.opacityPeers ?? []) : [],
    ),
  );
  const excludeAreaPeer = (el: SVGElement | null) => (el && areaPeers.has(el) ? null : el);
  const otherMarks = {
    ...dom,
    any: (key: string) => excludeAreaPeer(dom.any(key)),
    point: (key: string) => excludeAreaPeer(dom.point(key)),
  };
  buildLineTweens(prev, next, container, otherMarks, tweens, ghosts, fromSnapshot);
  buildArcTweens(prev, next, container, dom, tweens, ghosts, gradients, fromSnapshot);
  // Either/or, never both: in canvas mode the SVG carries no point circles
  // for the DOM builder to find, and every point (including exit ghosts)
  // lives on the layer. Facets never draw on canvas.
  if (!canvas)
    buildPointTweens(prev, next, container, otherMarks, tweens, ghosts, gradients, fromSnapshot);
  else if ([...prev.marks, ...next.marks].some(({ type }) => type === 'point'))
    buildCanvasPointsTween(prev, next, canvas, tweens, fromSnapshot);
  buildRuleTweens(prev, next, container, dom, tweens, ghosts, fromSnapshot);
  buildTickTweens(prev, next, container, dom, tweens, ghosts, fromSnapshot);
  buildTextMarkTweens(prev, next, container, dom, tweens, ghosts, fromSnapshot);
  // Mark fill/stroke (a highlight mute recolors marks that never move)
  buildColorTweens(prev, next, otherMarks, tweens);
}

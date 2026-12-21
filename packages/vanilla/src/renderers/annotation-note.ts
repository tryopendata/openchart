/** Shared point and numbered-disc paint for callouts and the note list. */
import type { Point, ResolvedAnnotation } from '@opendata-ai/openchart-core';
import type { RenderContext } from '../render-context';
import { createSVGElement, setAttrs } from './svg-dom';

/** Keep the same endpoint marker when an inline callout becomes a note. */
export function renderCalloutDot(
  parent: SVGElement,
  dot: ResolvedAnnotation['dot'],
  ctx: RenderContext,
): void {
  if (!dot) return;
  const circle = createSVGElement('circle', ctx.factory);
  setAttrs(circle, {
    class: 'oc-annotation-dot',
    cx: dot.x,
    cy: dot.y,
    r: dot.radius,
    fill: dot.fill,
    stroke: dot.stroke,
    'stroke-width': dot.strokeWidth,
  });
  parent.appendChild(circle);
}

/** The plot disc and the matching list ordinal share the same contrast and type. */
export function renderNoteDisc(
  parent: SVGElement,
  point: Point,
  index: number,
  ink: string,
  surface: string,
  fontFamily: string,
  ctx: RenderContext,
  inPlot: boolean,
  radius = 8,
): void {
  const circle = createSVGElement('circle', ctx.factory);
  setAttrs(circle, {
    class: inPlot ? 'oc-annotation-footnote-marker' : 'oc-footnote-disc',
    cx: point.x,
    cy: point.y,
    r: radius,
    fill: ink,
    stroke: ink,
    'stroke-width': 0,
  });
  parent.appendChild(circle);
  const numeral = createSVGElement('text', ctx.factory);
  setAttrs(numeral, {
    class: inPlot ? 'oc-annotation-footnote-number' : 'oc-footnote-number',
    x: point.x,
    y: point.y,
    'dominant-baseline': 'central',
    'text-anchor': 'middle',
    'font-family': fontFamily,
    'font-size': Math.min(10.5, radius * 1.5),
    'font-weight': 700,
    fill: surface,
  });
  numeral.textContent = String(index);
  parent.appendChild(numeral);
}

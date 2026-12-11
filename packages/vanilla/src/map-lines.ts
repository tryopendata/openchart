/**
 * Draws map flow line marks: one `<g class="oc-map-line">` per mark holding a
 * transparent hit-area path, a canvas-colored casing, the visible stroke and
 * an optional arrowhead,
 * inside a single `<g class="oc-map-lines">`. Geometry comes from the engine's
 * marks; this module only turns them into SVG and stamps the data attributes
 * the camera, interaction and update tween read.
 */

import type { GeoMapLineMark } from '@opendata-ai/openchart-core';
import type { RenderContext } from './render-context';
import { createSVGElement, setAttrs } from './renderers/svg-dom';

const MIN_HIT_STROKE_WIDTH = 8;
/** Stroke opacity at a line's origin; it ramps to full at the destination, so direction reads without the arrowhead. */
const ORIGIN_FADE = 0.3;
/** Extra width of the canvas-colored outline under each stroke: 1 px a side. */
const CASING_WIDTH = 2;

/**
 * Append the lines group for `marks` to `parent`. Draws nothing for an empty list.
 */
export function renderLineMarks(
  parent: SVGElement,
  marks: GeoMapLineMark[],
  ctx: RenderContext,
): void {
  if (marks.length === 0) return;

  const group = createSVGElement('g', ctx.factory);
  group.setAttribute('class', 'oc-map-lines');

  for (const mark of marks) {
    const lineGroup = createSVGElement('g', ctx.factory);
    setAttrs(lineGroup, {
      class: 'oc-map-line',
      'data-line-key': mark.key,
      'data-curve': mark.curve,
      'data-x1': mark.x1,
      'data-y1': mark.y1,
      'data-x2': mark.x2,
      'data-y2': mark.y2,
      'data-line-length': mark.length,
      role: 'img',
    });
    if (mark.arrowPath) {
      lineGroup.setAttribute('data-arrow', 'true');
    }
    if (mark.aria?.label) {
      lineGroup.setAttribute('aria-label', mark.aria.label);
    }

    const hitWidth = Math.max(MIN_HIT_STROKE_WIDTH, mark.strokeWidth);
    const hitPath = createSVGElement('path', ctx.factory);
    setAttrs(hitPath, {
      class: 'oc-map-line-hit',
      d: mark.path,
      fill: 'none',
      stroke: 'transparent',
      'stroke-width': hitWidth,
      'data-base-stroke-width': hitWidth,
      'pointer-events': 'stroke',
    });
    lineGroup.appendChild(hitPath);

    const casingWidth = mark.strokeWidth + CASING_WIDTH;
    const casingPath = createSVGElement('path', ctx.factory);
    setAttrs(casingPath, {
      class: 'oc-map-line-casing',
      d: mark.path,
      fill: 'none',
      stroke: mark.casing,
      'stroke-width': casingWidth,
      'stroke-linecap': 'round',
      'data-base-stroke-width': casingWidth,
      'pointer-events': 'none',
    });
    lineGroup.appendChild(casingPath);

    const visiblePath = createSVGElement('path', ctx.factory);
    setAttrs(visiblePath, {
      class: 'oc-map-line-path',
      d: mark.path,
      fill: 'none',
      stroke: fadeStroke(lineGroup, mark, ctx),
      'stroke-width': mark.strokeWidth,
      'stroke-opacity': mark.strokeOpacity,
      'stroke-linecap': 'round',
      'data-base-stroke-width': mark.strokeWidth,
      'pointer-events': 'none',
    });
    lineGroup.appendChild(visiblePath);

    if (mark.arrowPath) {
      const arrow = createSVGElement('path', ctx.factory);
      setAttrs(arrow, {
        class: 'oc-map-line-arrow',
        d: mark.arrowPath,
        fill: mark.stroke,
        'fill-opacity': mark.strokeOpacity,
        stroke: mark.casing,
        'stroke-width': CASING_WIDTH / 2,
        'stroke-linejoin': 'round',
        'paint-order': 'stroke',
        'data-base-stroke-width': CASING_WIDTH / 2,
        'pointer-events': 'none',
      });
      lineGroup.appendChild(arrow);
    }

    group.appendChild(lineGroup);
  }

  parent.appendChild(group);
}

/**
 * Paint for a line's visible stroke: a gradient along the chord from a faded
 * origin to the full color at the destination. A path split at the projection
 * seam, or a paint that is already a `url()` reference, keeps its flat stroke.
 */
function fadeStroke(lineGroup: SVGElement, mark: GeoMapLineMark, ctx: RenderContext): string {
  const split = mark.path.indexOf('M', 1) !== -1;
  if (split || mark.stroke.startsWith('url(')) return mark.stroke;
  const id = ctx.ids.next('oc-map-line-fade');
  const defs = createSVGElement('defs', ctx.factory);
  const gradient = createSVGElement('linearGradient', ctx.factory);
  setAttrs(gradient, {
    id,
    class: 'oc-map-line-fade',
    gradientUnits: 'userSpaceOnUse',
    x1: mark.x1,
    y1: mark.y1,
    x2: mark.x2,
    y2: mark.y2,
  });
  for (const [offset, opacity] of [
    [0, ORIGIN_FADE],
    [1, 1],
  ] as const) {
    const stop = createSVGElement('stop', ctx.factory);
    setAttrs(stop, { offset, 'stop-color': mark.stroke, 'stop-opacity': opacity });
    gradient.appendChild(stop);
  }
  defs.appendChild(gradient);
  lineGroup.appendChild(defs);
  return `url(#${id})`;
}

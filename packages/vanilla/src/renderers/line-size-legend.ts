/**
 * Line width key renderer for map flow-lines layers.
 *
 * Draws horizontal tapered samples at the exact widths resolved by the engine's
 * size scale, each paired with its formatted value label.
 */

import type { GeoMapLineSizeLegendLayout } from '@opendata-ai/openchart-core';
import { flowShapeFromPath } from '@opendata-ai/openchart-engine/internal';
import { LINE_CASING_WIDTH } from '../map-lines';
import { createRenderContext, type RenderContext } from '../render-context';
import { applyTextStyle, createSVGElement, setAttrs } from './svg-dom';

/**
 * Render a map flow-line width key into `parent`.
 *
 * Emits no `data-legend-index` and marks the group `aria-hidden="true"`,
 * matching `renderSizeLegend` (magnitudes are carried in each mark's own
 * aria label rather than as interactive series toggles).
 */
export function renderLineSizeLegend(
  parent: SVGElement,
  legend: GeoMapLineSizeLegendLayout,
  casing: string,
  ctx: RenderContext = createRenderContext(),
): void {
  const g = createSVGElement('g', ctx.factory);
  setAttrs(g, {
    class: 'oc-legend oc-map-line-size-legend',
    'data-legend-channel': 'size',
    'aria-hidden': 'true',
  });
  // Absolute coordinates, not a group transform: getBBox() ignores a group's
  // transform, and the rendered-invariant overlap checks measure legends with it
  // (see renderSizeLegend in legend.ts).
  const ox = legend.bounds.x;
  const oy = legend.bounds.y;

  if (legend.title && legend.titleY !== undefined) {
    const title = createSVGElement('text', ctx.factory);
    title.setAttribute('class', 'oc-legend-title');
    setAttrs(title, { x: ox, y: oy + legend.titleY, 'text-anchor': 'start' });
    applyTextStyle(title, legend.titleStyle ?? legend.labelStyle);
    title.textContent = legend.title;
    g.appendChild(title);
  }

  for (const sample of legend.samples) {
    const y = oy + sample.y;
    const centerline = `M${ox + sample.x1} ${y} L${ox + sample.x2} ${y}`;
    const { shape } = flowShapeFromPath(centerline, { width: sample.strokeWidth, arrow: false });
    if (shape) {
      const outline = createSVGElement('path', ctx.factory);
      setAttrs(outline, {
        d: shape,
        fill: 'none',
        stroke: casing,
        'stroke-width': LINE_CASING_WIDTH,
        'stroke-linejoin': 'round',
      });
      g.appendChild(outline);
    }
    const body = createSVGElement('path', ctx.factory);
    setAttrs(body, { class: 'oc-map-line-size-sample', d: shape, fill: legend.stroke });
    g.appendChild(body);

    const label = createSVGElement('text', ctx.factory);
    setAttrs(label, {
      x: ox + sample.labelX,
      y: oy + sample.labelY,
    });
    applyTextStyle(label, legend.labelStyle);
    label.textContent = sample.label;
    g.appendChild(label);
  }

  parent.appendChild(g);
}

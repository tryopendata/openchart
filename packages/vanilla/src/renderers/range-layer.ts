/** A panel owns both layers. Explicit stacking and canvas keep all paint together. */
import type { ChartLayout } from '@opendata-ai/openchart-core';
import type { RenderContext } from '../render-context';
import { createSVGElement } from './svg-dom';

/** Reserve the ranges' paint order before axes and marks are drawn. */
export function reserveRangeLayer(parent: SVGElement, layout: ChartLayout, ctx: RenderContext) {
  if (!layout.annotations.some((note) => note.rect && note.zIndex === undefined)) return;
  const layer = createSVGElement('g', ctx.factory);
  layer.setAttribute('class', 'oc-annotations-under');
  parent.appendChild(layer);
  return layer;
}

/** Find the band paired with a label in this panel, including cloned sequence scenes. */
export function underRange(group: Element): SVGElement | null {
  if (!group.matches('g.oc-annotation-range')) return null;
  const index = group.getAttribute('data-annotation-index');
  if (index === null) return null;
  const panel = group.parentElement?.parentElement;
  return (
    panel?.querySelector<SVGElement>(
      `:scope > .oc-annotations-under > rect[data-annotation-index="${index}"]`,
    ) ?? null
  );
}

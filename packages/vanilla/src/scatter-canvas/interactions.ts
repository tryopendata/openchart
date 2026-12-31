/**
 * Pointer interactions for the canvas mark layer.
 *
 * In SVG mode each mark is its own element and the browser does hit-testing for
 * us (`interactions/tooltip-events.ts`, `interactions/chart-events.ts`). Canvas
 * has no elements, so listeners live on the canvas itself and hit-testing goes
 * through the layer's quadtree. Hover state and event payloads are the ones SVG
 * marks use (`interactions/mark-hover.ts`, `interactions/mark-event.ts`).
 */

import type { ChartEventHandlers, ChartLayout, TooltipContent } from '@opendata-ai/openchart-core';
import { indexMarks, markEvent } from '../interactions/mark-event';
import type { MarkHover } from '../interactions/mark-hover';
import type { TooltipManager } from '../tooltip';
import type { ScatterCanvasLayer } from './layer';

/** Hit tolerance in CSS px, beyond the point's own radius. */
const HIT_TOLERANCE_MOUSE = 8;
/** Fingers are blunter than mice. */
const HIT_TOLERANCE_TOUCH = 24;

export interface CanvasInteractionOptions {
  layer: ScatterCanvasLayer;
  /** The chart SVG, mounted in the same container as the canvas. */
  svg: SVGElement;
  layout: ChartLayout;
  tooltipDescriptors: Map<string, TooltipContent>;
  tooltipManager: TooltipManager;
  /** The chart's hovered mark, which outlives this canvas. */
  hover: Pick<MarkHover, 'enter' | 'leave'>;
  options?: Pick<ChartEventHandlers, 'onMarkClick'>;
}

/**
 * Wire pointer listeners on the layer's canvas. Returns a cleanup function that
 * removes them.
 */
export function wireCanvasInteractions({
  layer,
  svg,
  layout,
  tooltipDescriptors,
  tooltipManager,
  hover,
  options,
}: CanvasInteractionOptions): () => void {
  const canvas = layer.canvas;
  const marks = options?.onMarkClick && indexMarks(layout);
  const state = layer.state;

  // The layer paints at its authored CSS size, independently of backing DPI.
  const width = parseFloat(canvas.style.width);
  const height = parseFloat(canvas.style.height);
  const container = svg.parentElement ?? svg;

  let canvasRect: DOMRect | undefined;
  const invalidateRect = () => {
    canvasRect = undefined;
  };

  function toCanvas(e: PointerEvent): { x: number; y: number } {
    // The canvas is the event target. Its native offsets are in CSS layout
    // pixels even when a transform moves it without a resize or pointerenter.
    if (e.target === canvas && Number.isFinite(e.offsetX) && Number.isFinite(e.offsetY)) {
      return { x: e.offsetX, y: e.offsetY };
    }
    const rect = (canvasRect ??= canvas.getBoundingClientRect());
    return {
      x: (e.clientX - rect.left) * (rect.width && width ? width / rect.width : 1),
      y: (e.clientY - rect.top) * (rect.height && height ? height / rect.height : 1),
    };
  }

  function tolerance(e: PointerEvent): number {
    return e.pointerType === 'touch' ? HIT_TOLERANCE_TOUCH : HIT_TOLERANCE_MOUSE;
  }

  function clearHover(): void {
    if (state.hoverIndex === -1) return;
    state.hoverIndex = -1;
    layer.scheduleRepaint();
  }

  const handlePointerMove = (e: PointerEvent): void => {
    if (layer.isInteractionSuspended()) return;
    const { x, y } = toCanvas(e);
    const hit = layer.hitTest(x, y, tolerance(e));

    if (!hit) {
      tooltipManager.hide();
      clearHover();
      hover.leave();
      return;
    }

    const content = tooltipDescriptors.get(state.marks.markIds[hit.index]);
    if (content) {
      const rect = container.getBoundingClientRect();
      tooltipManager.show(content, e.clientX - rect.left, e.clientY - rect.top);
    }

    const changed = state.hoverIndex !== hit.index;
    if (changed) {
      state.hoverIndex = hit.index;
      layer.scheduleRepaint();
      hover.enter(state.marks.markIds[hit.index], e);
    }
  };

  const handlePointerDown = (e: PointerEvent): void => {
    if (layer.isInteractionSuspended()) return;
    if (!options?.onMarkClick) return;
    const { x, y } = toCanvas(e);
    const hit = layer.hitTest(x, y, tolerance(e));
    if (!hit) return;
    const mark = marks?.get(state.marks.markIds[hit.index]);
    if (mark) options.onMarkClick(markEvent(container, mark, e));
  };

  const handlePointerLeave = (): void => {
    // Leaving needs no hit test, so it counts while a transition suspends the others.
    hover.leave();
    if (layer.isInteractionSuspended()) return;
    tooltipManager.hide();
    clearHover();
  };

  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointerleave', handlePointerLeave);
  canvas.addEventListener('pointerenter', invalidateRect);
  window.addEventListener('scroll', invalidateRect, true);
  window.addEventListener('resize', invalidateRect);

  return () => {
    canvas.removeEventListener('pointermove', handlePointerMove);
    canvas.removeEventListener('pointerdown', handlePointerDown);
    canvas.removeEventListener('pointerleave', handlePointerLeave);
    canvas.removeEventListener('pointerenter', invalidateRect);
    window.removeEventListener('scroll', invalidateRect, true);
    window.removeEventListener('resize', invalidateRect);
  };
}

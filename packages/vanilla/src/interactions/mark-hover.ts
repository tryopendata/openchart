/** Decides when the pointer enters and leaves a chart's marks, across every render of the chart. */
import type { ChartEventHandlers, ChartLayout } from '@opendata-ai/openchart-core';
import { indexMarks, type MarkTarget, markEvent } from './mark-event';
import { markAtPointer, type SliceIndex } from './slice-index';

/** What one render put under the pointer. */
interface HoverScene {
  svg: SVGElement;
  slices: SliceIndex | null;
  /** A canvas finds its own points and reports them through `enter` and `leave`. */
  canvas: boolean;
  marks: Map<string, MarkTarget>;
}

/**
 * The hovered mark of one chart. It outlives the SVG, because a host that restyles the chart in
 * `onMarkHover` replaces the mark under a pointer that hasn't left it.
 */
export interface MarkHover {
  /** Read marks from a freshly rendered SVG, or from none while the chart is moving. */
  attach(svg: SVGElement | null, layout: ChartLayout, slices: SliceIndex | null): void;
  /** Leave the hovered mark if the last render dropped it. Hosts may re-render from the callback. */
  settle(): void;
  /** Enter a mark by its `data-mark-id`. Does nothing while the pointer is already on it. */
  enter(markId: string, event: MouseEvent): void;
  leave(): void;
  /** Leave any hovered mark and stop listening. */
  destroy(): void;
}

/** Watch a chart container's pointer and report the marks it enters and leaves. */
export function createMarkHover(
  container: HTMLElement,
  handlers: Pick<ChartEventHandlers, 'onMarkHover' | 'onMarkLeave'>,
): MarkHover {
  let scene: HoverScene | null = null;
  /** Identity of the hovered mark, which a re-render keeps while its element changes. */
  let hovered: string | null = null;

  function find(identity: string): MarkTarget | undefined {
    for (const mark of scene?.marks.values() ?? []) if (mark.identity === identity) return mark;
  }

  function leave(): void {
    if (hovered === null) return;
    hovered = null;
    handlers.onMarkLeave?.();
  }

  function enter(markId: string, event: MouseEvent): void {
    const identity = scene?.marks.get(markId)?.identity;
    if (identity && identity === hovered) return;
    leave();
    // The host can update or destroy the chart from its leave callback.
    const mark = identity && find(identity);
    if (!mark) return;
    hovered = mark.identity;
    handlers.onMarkHover?.(markEvent(container, mark, event));
  }

  function markIdAt(event: MouseEvent): string | null {
    const target = event.target as Element;
    if (!scene?.svg.contains(target)) return null;
    const mark =
      scene.slices && target.matches('[data-voronoi-overlay]')
        ? markAtPointer(scene.svg, scene.slices, event)
        : target.closest('[data-mark-id]');
    return mark?.getAttribute('data-mark-id') ?? null;
  }

  function onMove(event: MouseEvent): void {
    if (scene?.canvas) return;
    const id = markIdAt(event);
    if (id) enter(id, event);
    else leave();
  }

  // Browsers also send this to new elements under a resting pointer, so it never means a leave.
  function onEnter(event: MouseEvent): void {
    const id = markIdAt(event);
    if (id) enter(id, event);
  }

  function onLeave(event: MouseEvent): void {
    const id = (event.target as Element).getAttribute('data-mark-id');
    if (event.target === container || (id && scene?.marks.get(id)?.identity === hovered)) leave();
  }

  const listening = Boolean(handlers.onMarkHover || handlers.onMarkLeave);
  if (listening) {
    container.addEventListener('mousemove', onMove);
    container.addEventListener('mouseenter', onEnter, true);
    container.addEventListener('mouseleave', onLeave, true);
  }

  return {
    attach(svg, layout, slices) {
      scene =
        svg && listening
          ? { svg, slices, canvas: layout.markRenderMode === 'canvas', marks: indexMarks(layout) }
          : null;
    },
    settle() {
      if (hovered !== null && !find(hovered)) leave();
    },
    enter,
    leave,
    destroy() {
      scene = null;
      container.removeEventListener('mousemove', onMove);
      container.removeEventListener('mouseenter', onEnter, true);
      container.removeEventListener('mouseleave', onLeave, true);
      leave();
    },
  };
}

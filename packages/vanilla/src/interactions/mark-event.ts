/** Builds the `MarkEvent` a chart reports for a mark, from the layout rather than the DOM. */
import type { ChartLayout, MarkEvent } from '@opendata-ai/openchart-core';
import { layoutScale } from '../layout-size';
import { markSeries } from '../renderers/marks';
import { isTrendObservation } from './slice-index';

/** A mark as events describe it. */
export interface MarkTarget extends Pick<MarkEvent, 'datum' | 'series'> {
  /** The same for one mark in every render that keeps its key. */
  identity: string;
}

/** Index a layout's data marks by `data-mark-id`. */
export function indexMarks(layout: ChartLayout): Map<string, MarkTarget> {
  const panels = new Map(
    layout.facet?.panels.flatMap((panel) => panel.marks.map((mark) => [mark, panel.key] as const)),
  );
  const targets = new Map<string, MarkTarget>();
  for (const [index, mark] of layout.marks.entries()) {
    if (mark.type === 'textMark' || mark.type === 'tick') continue;
    if (mark.type === 'rule' && !isTrendObservation(mark)) continue;
    const id = `${mark.type}-${index}`;
    targets.set(id, {
      datum: Array.isArray(mark.data) ? (mark.data[0] ?? {}) : mark.data,
      series: markSeries(mark),
      identity: JSON.stringify([mark.type, panels.get(mark), mark.key ?? id]),
    });
  }
  return targets;
}

/** Describe a mouse event on a mark, positioned in the chart container. */
export function markEvent(container: Element, mark: MarkTarget, event: MouseEvent): MarkEvent {
  const rect = container.getBoundingClientRect();
  const scale = layoutScale(container);
  return {
    datum: mark.datum,
    series: mark.series,
    position: {
      x: (event.clientX - rect.left) / scale.x,
      y: (event.clientY - rect.top) / scale.y,
    },
    event,
  };
}

/** Routes clicks on chart marks, the trend overlay and annotations to chart callbacks. */
import type { Annotation, ChartEventHandlers, ChartLayout } from '@opendata-ai/openchart-core';
import { indexMarks, markEvent } from './mark-event';
import { buildElementRef } from './selection';
import { markAtPointer, type SliceIndex } from './slice-index';

/** Report clicks on marks, including a trend the reader overlay covers. */
function wireMarkClicks(
  svg: SVGElement,
  layout: ChartLayout,
  onMarkClick: NonNullable<ChartEventHandlers['onMarkClick']>,
  slices: SliceIndex | null,
  cleanups: Array<() => void>,
) {
  const marks = indexMarks(layout);
  const container = svg.parentElement ?? svg;
  for (const el of svg.querySelectorAll<SVGElement>('[data-mark-id]')) {
    const mark = marks.get(el.getAttribute('data-mark-id')!);
    if (!mark) continue;
    const click = (event: MouseEvent) => onMarkClick(markEvent(container, mark, event));
    el.addEventListener('click', click);
    cleanups.push(() => el.removeEventListener('click', click));
  }

  const overlay = slices && svg.querySelector<SVGElement>('[data-voronoi-overlay]');
  if (!overlay) return;
  // Selection capture forwards the click first when attached. Series search
  // suppresses that listener even in select mode, so listen in every mode.
  const forward = (event: MouseEvent) => {
    const el = markAtPointer(svg, slices, event);
    if (!el) return;
    event.stopPropagation();
    el.dispatchEvent(new MouseEvent('click', event));
  };
  overlay.addEventListener('click', forward);
  cleanups.push(() => overlay.removeEventListener('click', forward));
}

/** Wire click callbacks for one render and return a function that removes the listeners. */
export function wireChartEvents(
  svg: SVGElement,
  layout: ChartLayout,
  specAnnotations: Annotation[],
  handlers: ChartEventHandlers,
  slices: SliceIndex | null,
): () => void {
  const cleanups: Array<() => void> = [];

  if (handlers.onMarkClick) wireMarkClicks(svg, layout, handlers.onMarkClick, slices, cleanups);

  if (handlers.onAnnotationClick) {
    const annotationElements = svg.querySelectorAll(
      '.oc-annotation, .oc-annotations-under rect[data-annotation-index], [data-note-spec-index]',
    );

    for (let i = 0; i < annotationElements.length; i++) {
      const el = annotationElements[i];
      const noteIndex = el.getAttribute('data-note-spec-index');
      const ref =
        noteIndex !== null
          ? {
              type: 'annotation' as const,
              index: Number(noteIndex),
              id: el.getAttribute('data-note-id') ?? undefined,
              path: el.getAttribute('data-note-path') ?? `/annotations/${noteIndex}`,
            }
          : buildElementRef(el, specAnnotations);
      if (!ref || ref.type !== 'annotation') continue;
      const specAnnotation = specAnnotations[ref.index];
      if (!specAnnotation) continue;

      const handleClick = (e: Event) => {
        const mouseEvent = e as MouseEvent;
        handlers.onAnnotationClick!(specAnnotation, mouseEvent, ref);
      };

      el.addEventListener('click', handleClick);
      cleanups.push(() => el.removeEventListener('click', handleClick));
    }
  }

  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
  };
}

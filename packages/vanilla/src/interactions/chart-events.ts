/** Routes mouse events from chart marks, the trend overlay and annotations to chart callbacks. */
import type {
  Annotation,
  ChartEventHandlers,
  ChartLayout,
  MarkEvent,
} from '@opendata-ai/openchart-core';
import { layoutScale } from '../layout-size';
import { buildElementRef } from './selection';
import { isTrendObservation, markAtPointer, type SliceIndex } from './slice-index';

type MarkData = Pick<MarkEvent, 'datum' | 'series'>;

function buildMarkDataMap(layout: ChartLayout): Map<string, MarkData> {
  const map = new Map<string, MarkData>();
  for (const [index, mark] of layout.marks.entries()) {
    const id = `${mark.type}-${index}`;
    switch (mark.type) {
      case 'line':
      case 'area':
        map.set(id, { datum: mark.data[0] ?? {}, series: mark.seriesKey });
        break;
      case 'rule':
        if (isTrendObservation(mark)) map.set(id, { datum: mark.data });
        break;
      case 'rect':
      case 'arc':
      case 'point':
        map.set(id, { datum: mark.data });
        break;
    }
  }
  return map;
}

function markEvent(svg: SVGElement, el: Element, mark: MarkData, event: MouseEvent): MarkEvent {
  const container = svg.parentElement ?? svg;
  const rect = container.getBoundingClientRect();
  const scale = layoutScale(container);
  return {
    datum: mark.datum,
    series: mark.series ?? el.getAttribute('data-series') ?? undefined,
    position: {
      x: (event.clientX - rect.left) / scale.x,
      y: (event.clientY - rect.top) / scale.y,
    },
    event,
  };
}

function wireOverlay(
  svg: SVGElement,
  overlay: SVGElement,
  slices: SliceIndex,
  marks: Map<string, MarkData>,
  handlers: ChartEventHandlers,
): () => void {
  let hovered: Element | null = null;
  const leave = () => {
    if (!hovered) return;
    hovered = null;
    handlers.onMarkLeave?.();
  };

  const onPointer = (event: MouseEvent) => {
    const el = markAtPointer(svg, slices, event);
    if (event.type === 'click') {
      if (!el) return;
      event.stopPropagation();
      el.dispatchEvent(new MouseEvent('click', event));
      return;
    }

    if (el === hovered) return;
    leave();
    if (!el) return;
    const mark = marks.get(el.getAttribute('data-mark-id')!);
    if (!mark) return;
    hovered = el;
    handlers.onMarkHover?.(markEvent(svg, el, mark, event));
  };

  // Selection capture forwards the click first when attached. Series search
  // suppresses that listener even in select mode, so listen in every mode.
  if (handlers.onMarkClick) overlay.addEventListener('click', onPointer);
  if (handlers.onMarkHover || handlers.onMarkLeave) {
    overlay.addEventListener('mousemove', onPointer);
    overlay.addEventListener('mouseleave', leave);
  }
  return () => {
    overlay.removeEventListener('click', onPointer);
    overlay.removeEventListener('mousemove', onPointer);
    overlay.removeEventListener('mouseleave', leave);
    leave();
  };
}

function wireMarks(
  svg: SVGElement,
  layout: ChartLayout,
  handlers: ChartEventHandlers,
  slices: SliceIndex | null,
  cleanups: Array<() => void>,
) {
  const marks = buildMarkDataMap(layout);
  for (const el of svg.querySelectorAll<SVGElement>('[data-mark-id]')) {
    const mark = marks.get(el.getAttribute('data-mark-id')!);
    if (!mark) continue;
    if (handlers.onMarkClick) {
      const click = (event: MouseEvent) => handlers.onMarkClick!(markEvent(svg, el, mark, event));
      el.addEventListener('click', click);
      cleanups.push(() => el.removeEventListener('click', click));
    }
    if (handlers.onMarkHover) {
      const enter = (event: MouseEvent) => handlers.onMarkHover!(markEvent(svg, el, mark, event));
      el.addEventListener('mouseenter', enter);
      cleanups.push(() => el.removeEventListener('mouseenter', enter));
    }
    if (handlers.onMarkLeave) {
      const leave = () => handlers.onMarkLeave!();
      el.addEventListener('mouseleave', leave);
      cleanups.push(() => el.removeEventListener('mouseleave', leave));
    }
  }

  const overlay = slices && svg.querySelector<SVGElement>('[data-voronoi-overlay]');
  if (overlay) cleanups.push(wireOverlay(svg, overlay, slices, marks, handlers));
}

/** Wire chart callbacks for one render and return a function that removes the listeners. */
export function wireChartEvents(
  svg: SVGElement,
  layout: ChartLayout,
  specAnnotations: Annotation[],
  handlers: ChartEventHandlers,
  slices: SliceIndex | null,
): () => void {
  const cleanups: Array<() => void> = [];

  if (handlers.onMarkClick || handlers.onMarkHover || handlers.onMarkLeave) {
    wireMarks(svg, layout, handlers, slices, cleanups);
  }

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

import type { Annotation, ChartEventHandlers, ChartLayout } from '@opendata-ai/openchart-core';
import { layoutScale } from '../layout-size';
import { buildElementRef } from './selection';
import { isTrendObservation, markAtPointer, type SliceIndex } from './slice-index';

/**
 * Build a map from data-mark-id to { datum, series } so event handlers
 * can look up the data row associated with a clicked/hovered mark element.
 */
function buildMarkDataMap(
  layout: ChartLayout,
): Map<string, { datum: Record<string, unknown>; series?: string }> {
  const map = new Map<string, { datum: Record<string, unknown>; series?: string }>();

  for (let i = 0; i < layout.marks.length; i++) {
    const mark = layout.marks[i];
    switch (mark.type) {
      case 'line':
        map.set(`line-${i}`, {
          datum: mark.data[0] ?? {},
          series: mark.seriesKey,
        });
        break;
      case 'area':
        map.set(`area-${i}`, {
          datum: mark.data[0] ?? {},
          series: mark.seriesKey,
        });
        break;
      case 'rule':
        if (isTrendObservation(mark)) map.set(`rule-${i}`, { datum: mark.data });
        break;
      case 'rect':
        map.set(`rect-${i}`, { datum: mark.data });
        break;
      case 'arc':
        map.set(`arc-${i}`, { datum: mark.data });
        break;
      case 'point':
        map.set(`point-${i}`, { datum: mark.data });
        break;
    }
  }

  return map;
}

/**
 * Wire chart event handlers (onMarkClick, onMarkHover, onMarkLeave) to mark
 * elements, onLegendToggle to legend entries, and onAnnotationClick to annotation
 * elements inside an SVG.
 *
 * Returns a cleanup function to remove all listeners.
 */
export function wireChartEvents(
  svg: SVGElement,
  layout: ChartLayout,
  specAnnotations: Annotation[],
  handlers: ChartEventHandlers,
  slices: SliceIndex | null,
): () => void {
  const cleanups: Array<() => void> = [];
  const markDataMap = buildMarkDataMap(layout);

  if (handlers.onMarkClick || handlers.onMarkHover || handlers.onMarkLeave) {
    const markElements = svg.querySelectorAll('[data-mark-id]');

    for (const el of markElements) {
      const markId = el.getAttribute('data-mark-id');
      if (!markId) continue;

      const markInfo = markDataMap.get(markId);
      if (!markInfo) continue;

      const series = markInfo.series ?? el.getAttribute('data-series') ?? undefined;

      if (handlers.onMarkClick) {
        const handleClick = (e: Event) => {
          const mouseEvent = e as MouseEvent;
          const container = svg.parentElement ?? svg;
          const rect = container.getBoundingClientRect();
          const scale = layoutScale(container);
          handlers.onMarkClick!({
            datum: markInfo.datum,
            series,
            position: {
              x: (mouseEvent.clientX - rect.left) / scale.x,
              y: (mouseEvent.clientY - rect.top) / scale.y,
            },
            event: mouseEvent,
          });
        };
        el.addEventListener('click', handleClick);
        cleanups.push(() => el.removeEventListener('click', handleClick));
      }

      // Isolated area intervals participate in slice clicks only.
      if (markId.startsWith('rule-')) continue;

      if (handlers.onMarkHover) {
        const handleEnter = (e: Event) => {
          const mouseEvent = e as MouseEvent;
          const container = svg.parentElement ?? svg;
          const rect = container.getBoundingClientRect();
          const scale = layoutScale(container);
          handlers.onMarkHover!({
            datum: markInfo.datum,
            series,
            position: {
              x: (mouseEvent.clientX - rect.left) / scale.x,
              y: (mouseEvent.clientY - rect.top) / scale.y,
            },
            event: mouseEvent,
          });
        };
        el.addEventListener('mouseenter', handleEnter);
        cleanups.push(() => el.removeEventListener('mouseenter', handleEnter));
      }

      if (handlers.onMarkLeave) {
        const handleLeave = () => {
          handlers.onMarkLeave!();
        };
        el.addEventListener('mouseleave', handleLeave);
        cleanups.push(() => el.removeEventListener('mouseleave', handleLeave));
      }
    }
  }

  // Selection capture forwards the click first when attached. Series search
  // suppresses that listener even in select mode, so listen in every mode.
  const overlay = handlers.onMarkClick && slices && svg.querySelector('[data-voronoi-overlay]');
  if (overlay) {
    const onOverlayClick = (event: Event) => {
      const click = event as MouseEvent;
      const mark = markAtPointer(svg, slices, click);
      if (!mark) return;
      click.stopPropagation();
      mark.dispatchEvent(new MouseEvent('click', click));
    };
    overlay.addEventListener('click', onOverlayClick);
    cleanups.push(() => overlay.removeEventListener('click', onOverlayClick));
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

/** Batch keyboard nudges for callouts, range labels and reference labels. */
import type {
  ChartLayout,
  ElementRef,
  ResolvedAnnotation,
  TextAnnotation,
} from '@opendata-ai/openchart-core';
import { activeAnnotationSource } from '@opendata-ai/openchart-core/internal';
import {
  createAnnotationEditContext,
  inverseLabelPlacement,
  previewAnnotationMove,
} from '@opendata-ai/openchart-engine';
import { updateAnnotationGeometry } from '../renderers/annotations';
import { createLabelGesture } from './editing-drags';
import type { GestureEdit } from './gesture-edit';
import { findElementByRef } from './selection';

type PendingNudge = { dx: number; dy: number } & (
  | { gesture: ReturnType<typeof createLabelGesture> }
  | {
      ctx: ReturnType<typeof createAnnotationEditContext>;
      ref: ElementRef;
      authored: TextAnnotation;
      original: ResolvedAnnotation;
    }
);

function beginNudge(
  layout: ChartLayout,
  spec: unknown,
  svg: SVGElement,
  ref: Extract<ElementRef, { type: 'annotation' }>,
): PendingNudge | undefined {
  const authored = activeAnnotationSource(spec, layout.dimensions.width).annotations[ref.index];
  if (authored?.type === 'range' || authored?.type === 'refline') {
    const label = findElementByRef(svg, ref)?.querySelector<SVGTextElement>('.oc-annotation-label');
    if (!label) return;
    return { gesture: createLabelGesture(label, authored, ref), dx: 0, dy: 0 };
  }
  if (authored?.type !== 'text') return;
  const ctx = createAnnotationEditContext(layout, spec);
  try {
    previewAnnotationMove(ctx, ref, { dx: 0, dy: 0 });
  } catch (cause) {
    // A stale selection or a shared facet reference has no single label to move.
    if (
      cause instanceof Error &&
      cause.message === 'Annotation reference is missing or ambiguous in this edit context'
    )
      return;
    throw cause;
  }
  const annotations =
    ref.facetInstance !== undefined
      ? layout.facet?.panels.find((panel) => panel.key === ref.facetInstance)?.annotations
      : layout.annotations;
  const original = annotations?.find((annotation) => annotation.specIndex === ref.index);
  if (!original) return;
  return { ctx, ref, authored, original, dx: 0, dy: 0 };
}

/** Batch keyboard repeats into one placement transaction; flush before other gestures. */
export function createAnnotationNudges(
  read: () => {
    layout: ChartLayout;
    spec: unknown;
    svg: SVGElement | null;
    selected: ElementRef | null;
  },
  emit: (edit: GestureEdit) => void,
) {
  let pending: PendingNudge | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    const batch = pending;
    pending = undefined;
    if (!batch) return;
    if ('gesture' in batch) {
      batch.gesture.restore();
      emit(batch.gesture.edit(batch.dx, batch.dy));
      return;
    }
    const preview = previewAnnotationMove(batch.ctx, batch.ref, batch);
    const placement = inverseLabelPlacement(batch.ctx, batch.ref, preview.bounds!);
    const { svg, layout } = read();
    const target = svg && findElementByRef(svg, batch.ref);
    if (target)
      updateAnnotationGeometry(target, batch.original, layout.theme.colors.neutral.surface);
    emit({
      type: 'annotation',
      element: batch.ref,
      annotation: batch.authored,
      offset: placement.offset!,
      anchor: placement.anchor,
      responsive: false,
    });
  };
  const keydown = (event: KeyboardEvent): boolean => {
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)
    )
      return false;
    const { layout, spec, svg, selected } = read();
    if (!svg || selected?.type !== 'annotation') return false;
    pending ??= beginNudge(layout, spec, svg, selected);
    if (!pending) return false;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    pending.dx += event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    pending.dy += event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    if ('gesture' in pending) pending.gesture.preview(pending.dx, pending.dy);
    else {
      const target = findElementByRef(svg, pending.ref);
      if (target)
        updateAnnotationGeometry(
          target,
          previewAnnotationMove(pending.ctx, pending.ref, pending),
          layout.theme.colors.neutral.surface,
        );
    }
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    return true;
  };
  const keyup = (event: KeyboardEvent) => {
    if (!pending || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key))
      return;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(flush, 500);
  };
  return { keydown, keyup, flush };
}

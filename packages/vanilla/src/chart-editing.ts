import { inverseReferenceOffset } from '@opendata-ai/openchart-engine/internal';
import { findNoteTarget } from './a11y/graphic-root';
/**
 * Select and edit interaction for chart mounts: element selection with its
 * overlay, inline text editing, keyboard nudges, and translating gestures into
 * edit transactions for the host's `onEdit`.
 *
 * The session outlives individual renders. `attach()` wires a freshly rendered
 * SVG and restores the selection overlay; `detach()` tears that wiring down
 * before the next render replaces the SVG.
 */

import type {
  Annotation,
  ChartInput,
  ChartLayout,
  ElementRef,
  LayerInput,
  TextAnnotation,
} from '@opendata-ai/openchart-core';
import { applyEditTransaction, cssTokenDefault } from '@opendata-ai/openchart-core';
import { activeAnnotationSource } from '@opendata-ai/openchart-core/internal';
import {
  annotationXInvert,
  buildElementRef,
  findElementByRef,
  getEditableElements,
  getElementText,
  invertScale,
  isTextEditable,
  refsEqual,
  renderSelectionOverlay,
  withElementPath,
} from './interactions';
import { createAnnotationNudges } from './interactions/annotation-nudges';
import { editToTransaction } from './interactions/edit-transactions';
import type { GestureEdit } from './interactions/gesture-edit';
import { PLACEMENT_SURFACE_CLASS } from './interactions/placement';
import { findSelectionTargets } from './interactions/selection';
import { markAtPointer, type SliceIndex } from './interactions/slice-index';
import type { MountOptions, SelectOptions } from './mount-types';
import { createTextEditOverlay, createTextEditOverlayAtPosition } from './text-edit-overlay';

function makeEditable(svg: SVGElement): void {
  svg.setAttribute('tabindex', '0');
  svg.style.outline = 'none';
  for (const target of svg.querySelectorAll<SVGElement>('[data-axis], rect.oc-annotation-range')) {
    target.style.pointerEvents = 'auto';
  }
}

function selectionLabel(
  ref: ElementRef,
  spec: ChartInput | LayerInput,
  width: number,
  target: SVGElement,
): string {
  switch (ref.type) {
    case 'chrome':
      return ref.key.charAt(0).toUpperCase() + ref.key.slice(1);
    case 'annotation': {
      const text = getElementText(ref, spec, width)?.trim();
      if (!text) return `Annotation ${ref.index + 1}`;
      const characters = [...text];
      return `Annotation: ${characters.length > 60 ? `${characters.slice(0, 59).join('')}…` : text}`;
    }
    case 'series':
      return ref.series ? `Series: ${ref.series}` : 'Series';
    case 'legend':
      return 'Legend';
    case 'legend-entry':
      return `Legend entry: ${ref.series}`;
    case 'axis':
      return { x: 'X axis', x2: 'Top X axis', y: 'Y axis', y2: 'Right Y axis' }[ref.axis];
    case 'mark':
      return target.getAttribute('aria-label') || `Mark: ${ref.key}`;
    case 'column':
      return ref.key;
  }
}

/** Live mount state the session reads. Getters, because renders and updates replace it. */
export interface EditSessionContext {
  container: HTMLElement;
  options: MountOptions | undefined;
  selectable: boolean;
  editing: boolean;
  spec(): ChartInput | LayerInput;
  layout(): ChartLayout;
  pinnedLayout(spec: ChartInput | LayerInput): ChartLayout;
  svg(): SVGElement | null;
  destroyed(): boolean;
}

export interface EditSession {
  readonly selected: ElementRef | null;
  readonly isTextEditing: boolean;
  /** Turn a gesture into an edit transaction and hand it to `onEdit`. */
  emit(edit: GestureEdit): void;
  select(target: ElementRef, options?: SelectOptions): void;
  deselect(): void;
  /** Commit any keyboard nudge in progress. */
  flush(): void;
  setRevision(revision: MountOptions['revision']): void;
  /** Replace the selection from a controlled update; applied on the next attach. */
  setSelection(ref: ElementRef | null | undefined): void;
  /**
   * Annotation indices whose geometry an edit gesture already previewed, when
   * the update replacing `prevLayout` applies that edit. Clears the record.
   */
  takeSettled(prevLayout: ChartLayout, layoutOnly: boolean): ReadonlySet<number> | undefined;
  /** Wire selection and keyboard editing on a freshly rendered SVG. */
  attach(svg: SVGElement, slices: SliceIndex | null): void;
  /** Tear down the current SVG's wiring and any open text editor. */
  detach(): void;
  destroy(): void;
}

export function createEditSession(ctx: EditSessionContext): EditSession {
  const { container, options, selectable, editing } = ctx;

  let selectedElement: ElementRef | null = selectable ? (options?.selectedElement ?? null) : null;
  let overlayElement: SVGGElement | null = null;
  let stampedElements: SVGElement[] = [];
  let hadSelectionBeforeAttach = false;
  let liveRegion: HTMLDivElement | null = null;
  let firstAnnouncement: number | undefined;
  let pendingAnnouncement = '';
  let disposed = false;
  let isTextEditingActive = false;
  let textEditCleanup: (() => void) | null = null;
  let cleanupSelection: (() => void) | null = null;
  let cleanupKeyboardEdit: (() => void) | null = null;

  let editRevision = options?.revision;
  let settledEdit: { layout: ChartLayout; indices: ReadonlySet<number> } | null = null;
  const annotationNudges = createAnnotationNudges(
    () => ({
      layout: ctx.layout(),
      spec: ctx.spec(),
      svg: ctx.svg(),
      selected: selectedElement,
    }),
    emitEdit,
  );

  function emitEdit(edit: GestureEdit): void {
    const spec = ctx.spec();
    const source = activeAnnotationSource(spec, ctx.layout().dimensions.width);
    // The first pin can release an entire lane and change the text anchor.
    // Measure the new zero-offset position once on release, never on pointermove.
    if (
      (edit.type === 'range-label' || edit.type === 'refline-label') &&
      edit.annotation.labelOffset === undefined
    ) {
      const pin = editToTransaction(
        spec,
        { ...edit, labelOffset: { dx: 0, dy: 0 } },
        editRevision,
        source,
      );
      if (!pin) return;
      const result = applyEditTransaction(spec, pin);
      if (!result.ok) return;
      const labelOffset = inverseReferenceOffset(
        ctx.layout(),
        ctx.pinnedLayout(result.spec),
        edit.element,
        edit.labelOffset,
      );
      if (!labelOffset) return;
      edit = { ...edit, labelOffset };
    }
    const tx = editToTransaction(spec, edit, editRevision, source);
    if (!tx) return;
    if (!applyEditTransaction(spec, tx).ok) return;
    // Placement gestures previewed the committed geometry, so the update that
    // applies them must not tween from the pre-gesture layout (release would jump).
    if (
      'element' in edit &&
      edit.element.type === 'annotation' &&
      edit.type !== 'delete' &&
      edit.type !== 'text-edit'
    ) {
      settledEdit = { layout: ctx.layout(), indices: new Set([edit.element.index]) };
    }
    options?.onEdit?.(tx);
  }

  function getSpecAnnotations(): Annotation[] {
    return activeAnnotationSource(ctx.spec(), ctx.layout().dimensions.width).annotations;
  }

  function closeTextEditor(): void {
    if (textEditCleanup) {
      textEditCleanup();
      textEditCleanup = null;
      isTextEditingActive = false;
    }
  }

  function announceSelection(message: string): void {
    if (disposed) return;
    if (!liveRegion) {
      const region = document.createElement('div');
      region.className = 'oc-sr-only';
      region.setAttribute('aria-live', 'polite');
      region.setAttribute('aria-atomic', 'true');
      container.append(region);
      liveRegion = region;
      // Give assistive technology a chance to register the empty live region.
      firstAnnouncement = window.setTimeout(() => {
        firstAnnouncement = undefined;
        region.textContent = pendingAnnouncement;
      }, 0);
    }
    if (firstAnnouncement === undefined) liveRegion.textContent = message;
    else pendingAnnouncement = message;
  }

  function clearSelectionPresentation(): void {
    for (const element of stampedElements) element.removeAttribute('data-selected');
    stampedElements = [];
    overlayElement?.remove();
    overlayElement = null;
  }

  function showSelection(svg: SVGElement, ref: ElementRef, targets: SVGElement[]): void {
    clearSelectionPresentation();
    for (const element of targets) element.setAttribute('data-selected', 'true');
    stampedElements = targets;
    overlayElement = renderSelectionOverlay(
      svg,
      ref,
      ctx.layout(),
      options?.selectionColor,
      targets,
    );
  }

  function selectElement(target: ElementRef, selectOptions?: SelectOptions): void {
    annotationNudges.flush();
    let svgElement = ctx.svg();
    if (!selectable || disposed || !svgElement || !target || typeof target !== 'object') return;

    let targets = findSelectionTargets(svgElement, target);
    if (!targets.length) return;
    const ref = withElementPath(target, ctx.spec(), ctx.layout().dimensions.width);
    const changed = !refsEqual(selectedElement, ref);

    if (selectedElement && changed) {
      deselectElement(false);
      if (options?.onDeselect) {
        // A controlled host can replace the SVG or end the session in this callback.
        svgElement = ctx.svg();
        if (disposed) return;
        targets = svgElement ? findSelectionTargets(svgElement, ref) : [];
        if (!svgElement || !targets.length) {
          if (!selectedElement) announceSelection('Selection cleared');
          return;
        }
      }
    }

    selectedElement = ref;
    showSelection(svgElement, ref, targets);
    if (changed)
      announceSelection(
        `Selected ${selectionLabel(ref, ctx.spec(), ctx.layout().dimensions.width, targets[0])}`,
      );
    options?.onSelect?.(ref);

    if (selectOptions?.focus !== false) {
      (svgElement as SVGSVGElement).focus({ preventScroll: true });
    }
  }

  function deselectElement(announce = true): void {
    annotationNudges.flush();
    if (!selectedElement) return;

    if (isTextEditingActive) closeTextEditor();

    const prev = selectedElement;
    selectedElement = null;
    clearSelectionPresentation();
    if (announce) announceSelection('Selection cleared');
    options?.onDeselect?.(prev);
  }

  function enterTextEditing(): void {
    annotationNudges.flush();
    const svgElement = ctx.svg();
    if (!svgElement || !selectedElement || isTextEditingActive) return;

    const specAnnotations = getSpecAnnotations();
    if (!isTextEditable(selectedElement, specAnnotations)) return;

    const currentText = getElementText(selectedElement, ctx.spec(), ctx.layout().dimensions.width);
    if (currentText === null) return;

    const target = findElementByRef(svgElement, selectedElement);
    if (!target) return;

    const textEl = target.tagName === 'text' ? target : target.querySelector('text');
    if (!textEl) return;

    isTextEditingActive = true;
    const editRef = selectedElement;

    const overlay = createTextEditOverlay({
      container,
      svg: svgElement as SVGSVGElement,
      targetElement: textEl as SVGElement,
      currentText,
      onCommit: (newText: string) => {
        isTextEditingActive = false;
        textEditCleanup = null;

        if (newText !== currentText) {
          emitEdit({
            type: 'text-edit',
            element: editRef,
            oldText: currentText,
            newText,
          });
        }
      },
      onCancel: () => {
        isTextEditingActive = false;
        textEditCleanup = null;
      },
    });

    textEditCleanup = overlay.destroy;
  }

  const refFor = (target: Element, annotations = getSpecAnnotations()) =>
    buildElementRef(target, annotations, ctx.spec(), {
      markSelection: options?.markSelection,
      layout: ctx.layout(),
    });
  function pointerTarget(svg: SVGElement, event: MouseEvent | TouchEvent): Element {
    const target = event.target as Element;
    // A direct hit needs no lookup. Resolve the mark's row only on selection.
    if (target.closest('[data-mark-id]')) return target;
    const ref = refFor(target);
    // Value labels can sit outside the bar. Forward the click to its mark so
    // onMarkClick receives the same event as a click inside the bar.
    if (event.type === 'click' && ref?.type === 'mark' && target.closest('.oc-mark-labels'))
      return findElementByRef(svg, ref) ?? target;
    if (ref || target.classList.contains(PLACEMENT_SURFACE_CLASS)) return target;
    const point = 'touches' in event ? event.touches[0] : event;
    if (!point) return target;
    return (
      document
        .elementsFromPoint?.(point.clientX, point.clientY)
        .find(
          (candidate) =>
            svg.contains(candidate) && !candidate.matches('[data-axis]') && refFor(candidate),
        ) ?? target
    );
  }

  function wireSelectionEvents(svg: SVGElement, slices: SliceIndex | null): () => void {
    let hovered: Element | null = null;
    let hoverOverlay: SVGGElement | null = null;
    const handleClick = (e: Event) => {
      const mouseEvent = e as MouseEvent;
      // The placement surface sits over the marks and owns the click; forwarding it to the
      // mark underneath would select that mark and pull focus out of the placement editor.
      if ((mouseEvent.target as Element).classList.contains(PLACEMENT_SURFACE_CLASS)) return;
      let target = pointerTarget(svg, mouseEvent);
      if (slices && target.matches('[data-voronoi-overlay]')) {
        target = markAtPointer(svg, slices, mouseEvent) ?? target;
      }

      // Keep the mark's existing click callbacks when the reader surface covered it.
      if (target !== mouseEvent.target) {
        mouseEvent.stopPropagation();
        target.dispatchEvent(new MouseEvent('click', mouseEvent));
        return;
      }

      if (target.closest('a.oc-chrome-link')) mouseEvent.preventDefault();

      if (isTextEditingActive) return;

      const ref = refFor(target);
      if (ref) {
        selectElement(ref);
      } else {
        deselectElement();
      }
    };

    const handleMouseEnter = (e: Event) => {
      const hit = pointerTarget(svg, e as MouseEvent);
      const target = hit.closest('.oc-gridline')
        ? null
        : hit.closest(
            '[data-annotation-index], [data-chrome-key], .oc-legend:not(.oc-legend--size), [data-legend-index], [data-axis]',
          );
      if (hovered === target) return;
      hovered?.classList.remove('oc-editable-hover');
      hoverOverlay?.remove();
      hoverOverlay = null;
      hovered = target;
      hovered?.classList.add('oc-editable-hover');
      const ref = target && refFor(target);
      if (ref?.type === 'axis') {
        hoverOverlay = renderSelectionOverlay(
          svg,
          ref,
          ctx.layout(),
          `var(--_oc-editable-hover, ${cssTokenDefault('--oc-editable-hover', 'light')})`,
        );
        hoverOverlay?.setAttribute('class', 'oc-axis-hover-overlay');
      }
    };

    const handleMouseLeave = () => {
      hovered?.classList.remove('oc-editable-hover');
      hovered = null;
      hoverOverlay?.remove();
      hoverOverlay = null;
    };

    const handleDblClick = (e: Event) => {
      const mouseEvent = e as MouseEvent;
      const target = pointerTarget(svg, mouseEvent);
      const specAnnotations = getSpecAnnotations();
      const ref = refFor(target, specAnnotations);

      if (!editing) return;

      if (ref && isTextEditable(ref, specAnnotations)) {
        if (!refsEqual(selectedElement, ref)) {
          selectElement(ref);
        }
        enterTextEditing();
        return;
      }

      // Double-click on empty canvas: create a new annotation
      const layout = ctx.layout();
      const xInvert = layout && annotationXInvert(layout);
      if (!ref && xInvert && layout.yInvert) {
        const svgEl = svg as SVGSVGElement;
        const viewBox = svgEl.viewBox?.baseVal;
        const svgRect = svgEl.getBoundingClientRect();
        if (!viewBox || !svgRect.width || !svgRect.height) return;

        const vbScaleX = viewBox.width / svgRect.width;
        const vbScaleY = viewBox.height / svgRect.height;
        const svgX = (mouseEvent.clientX - svgRect.left) * vbScaleX;
        const svgY = (mouseEvent.clientY - svgRect.top) * vbScaleY;

        const area = layout.area;
        if (svgX < area.x || svgX > area.x + area.width) return;
        if (svgY < area.y || svgY > area.y + area.height) return;

        const dataX = invertScale(xInvert, svgX);
        const dataY = invertScale(layout.yInvert, svgY);

        isTextEditingActive = true;
        const overlay = createTextEditOverlayAtPosition({
          container,
          svg: svgEl,
          position: { x: svgX, y: svgY },
          onCommit: (text: string) => {
            isTextEditingActive = false;
            textEditCleanup = null;
            const annotation: TextAnnotation = { type: 'text', x: dataX, y: dataY, text };
            emitEdit({ type: 'add', annotation });
          },
          onCancel: () => {
            isTextEditingActive = false;
            textEditCleanup = null;
          },
        });
        textEditCleanup = overlay.destroy;
      }
    };

    // Legend toggles can replace the scene at the target; select it first.
    svg.addEventListener('click', handleClick, true);
    svg.addEventListener('mouseenter', handleMouseEnter, true);
    svg.addEventListener('mousemove', handleMouseEnter);
    svg.addEventListener('mouseleave', handleMouseLeave, true);
    svg.addEventListener('dblclick', handleDblClick);
    return () => {
      svg.removeEventListener('click', handleClick, true);
      handleMouseLeave();
      svg.removeEventListener('mouseenter', handleMouseEnter, true);
      svg.removeEventListener('mousemove', handleMouseEnter);
      svg.removeEventListener('mouseleave', handleMouseLeave, true);
      svg.removeEventListener('dblclick', handleDblClick);
    };
  }

  function wireKeyboardEditEvents(svg: SVGElement): () => void {
    const handleKeyDown = (e: KeyboardEvent) => {
      const specAnnotations = getSpecAnnotations();
      if (!isTextEditingActive && editing && annotationNudges.keydown(e)) return;
      if (e.key === 'Escape' || e.key === 'Delete' || e.key === 'Backspace')
        annotationNudges.flush();

      switch (e.key) {
        case 'Delete':
        case 'Backspace': {
          if (
            editing &&
            selectedElement &&
            selectedElement.type !== 'axis' &&
            selectedElement.type !== 'series' &&
            selectedElement.type !== 'mark' &&
            !isTextEditingActive
          ) {
            e.preventDefault();
            emitEdit({ type: 'delete', element: selectedElement });
          }
          break;
        }

        case 'Escape': {
          e.preventDefault();
          if (isTextEditingActive && textEditCleanup) {
            closeTextEditor();
          } else if (selectedElement) {
            deselectElement();
          }
          break;
        }

        case 'Tab': {
          if (e.target === svg && !isTextEditingActive) {
            const editables = getEditableElements(ctx.spec(), ctx.layout());
            if (!editables.length) break;
            annotationNudges.flush();
            const currentIndex = editables.findIndex((r) => refsEqual(r, selectedElement));
            const nextIndex = e.shiftKey ? currentIndex - 1 : currentIndex + 1;
            // Past either end (or Shift+Tab with nothing selected), release the
            // selection and let native Tab move focus out of the chart.
            if (
              nextIndex < 0 ||
              nextIndex >= editables.length ||
              (e.shiftKey && currentIndex < 0)
            ) {
              if (selectedElement) deselectElement();
              break;
            }
            e.preventDefault();
            selectElement(editables[nextIndex]);
          }
          break;
        }

        case 'Enter': {
          if (editing && selectedElement && !isTextEditingActive) {
            if (isTextEditable(selectedElement, specAnnotations)) {
              e.preventDefault();
              enterTextEditing();
            }
          }
          break;
        }
      }
    };

    svg.addEventListener('keydown', handleKeyDown);
    const flushNudges = () => annotationNudges.flush();
    const releaseNudge = (event: KeyboardEvent) => annotationNudges.keyup(event);
    svg.addEventListener('keyup', releaseNudge);
    // A nudge held while focus leaves never sees its keyup; commit it instead of stranding it.
    svg.addEventListener('focusout', flushNudges);
    window.addEventListener('blur', flushNudges);
    const startGesture = (event: MouseEvent | TouchEvent) => {
      // The reader surface and gridlines can sit in front of a draggable band.
      const hit = editing ? pointerTarget(svg, event) : (event.target as Element);
      const target = hit.matches('rect.oc-annotation-range') ? hit : (event.target as Element);
      const ref = refFor(target);
      const previousLayout = ctx.layout();
      // Capture the specific handle before a controlled update replaces it.
      const role = target.closest('.oc-connector-handle, .oc-anchor-handle, .oc-annotation-label');
      const roleClass = target.matches('rect.oc-annotation-range')
        ? 'oc-annotation-label'
        : role?.getAttribute('class');
      const endpoint = role?.getAttribute('data-endpoint') ?? null;
      annotationNudges.flush();
      const svgElement = ctx.svg();
      if (
        ctx.destroyed() ||
        !ref ||
        !svgElement ||
        (ctx.layout() === previousLayout && target === event.target)
      )
        return;
      const group = findElementByRef(svgElement, ref);
      if (!group) return;
      const handleHost = role?.classList.contains('oc-anchor-handle')
        ? (findNoteTarget(group) ?? group)
        : group;
      const replacement = roleClass
        ? ([...handleHost.querySelectorAll('*')].find(
            (el) =>
              el.getAttribute('class') === roleClass &&
              el.getAttribute('data-endpoint') === endpoint,
          ) ?? group)
        : group;
      event.stopImmediatePropagation();
      event.preventDefault();
      const init = { bubbles: true, cancelable: true };
      replacement.dispatchEvent(
        event.type === 'mousedown'
          ? new MouseEvent('mousedown', {
              ...init,
              clientX: (event as MouseEvent).clientX,
              clientY: (event as MouseEvent).clientY,
              button: (event as MouseEvent).button,
            })
          : new TouchEvent('touchstart', {
              ...init,
              touches: [...(event as TouchEvent).touches],
              changedTouches: [...(event as TouchEvent).changedTouches],
            }),
      );
    };
    svg.addEventListener('mousedown', startGesture, true);
    svg.addEventListener('touchstart', startGesture, true);
    document.addEventListener('pointercancel', flushNudges, true);
    document.addEventListener('touchcancel', flushNudges, true);

    return () => {
      svg.removeEventListener('keydown', handleKeyDown);
      svg.removeEventListener('keyup', releaseNudge);
      svg.removeEventListener('focusout', flushNudges);
      window.removeEventListener('blur', flushNudges);
      svg.removeEventListener('mousedown', startGesture, true);
      svg.removeEventListener('touchstart', startGesture, true);
      document.removeEventListener('pointercancel', flushNudges, true);
      document.removeEventListener('touchcancel', flushNudges, true);
    };
  }

  function attach(svg: SVGElement, slices: SliceIndex | null): void {
    makeEditable(svg);
    cleanupSelection = wireSelectionEvents(svg, slices);
    cleanupKeyboardEdit = wireKeyboardEditEvents(svg);

    if (selectedElement) {
      // A controlled selection can arrive before the next layout commits its breakpoint.
      selectedElement = withElementPath(selectedElement, ctx.spec(), ctx.layout().dimensions.width);
      const targets = findSelectionTargets(svg, selectedElement);
      if (targets.length) {
        showSelection(svg, selectedElement, targets);
      } else {
        selectedElement = null;
        if (hadSelectionBeforeAttach) announceSelection('Selection cleared');
      }
    }
  }

  function detach(): void {
    cleanupSelection?.();
    cleanupSelection = null;
    cleanupKeyboardEdit?.();
    cleanupKeyboardEdit = null;
    closeTextEditor();
    hadSelectionBeforeAttach = stampedElements.length > 0;
    clearSelectionPresentation();
  }

  return {
    get selected() {
      return selectedElement;
    },
    get isTextEditing() {
      return isTextEditingActive;
    },
    emit: emitEdit,
    select: selectElement,
    deselect: deselectElement,
    flush: () => annotationNudges.flush(),
    setRevision(revision) {
      editRevision = revision;
    },
    setSelection(ref) {
      selectedElement = selectable ? (ref ?? null) : null;
    },
    takeSettled(prevLayout, layoutOnly) {
      const settled =
        settledEdit?.layout === prevLayout && !layoutOnly ? settledEdit.indices : undefined;
      settledEdit = null;
      return settled;
    },
    attach,
    detach,
    destroy() {
      disposed = true;
      detach();
      selectedElement = null;
      window.clearTimeout(firstAnnouncement);
      liveRegion?.remove();
      liveRegion = null;
    },
  };
}

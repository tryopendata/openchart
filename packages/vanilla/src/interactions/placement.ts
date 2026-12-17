import type { AnnotationPlacementTool, ChartLayout } from '@opendata-ai/openchart-core';
import { createTextEditOverlayAtPosition } from '../text-edit-overlay';
import { createDragHandler } from './drag-handler';
import type { GestureEdit } from './gesture-edit';
import { placementArmMessage, wirePlacementKeyboard } from './placement-keyboard';
import {
  drawPlacementCursor,
  drawRangePreview,
  type PlacementPoint,
  placementAnnotation,
  placementPoint,
  placementRangeAxis,
} from './placement-preview';

const PLACEMENT_SURFACE_CLASS = 'oc-placement-surface';

/**
 * Report whether an event target is the armed placement surface.
 * Clicks on it belong to placement, so selection must not reroute them to marks underneath.
 */
export function isPlacementSurface(target: EventTarget | null): boolean {
  return target instanceof Element && target.classList.contains(PLACEMENT_SURFACE_CLASS);
}

/** The placement tool and its render lifecycle for one chart mount. */
export interface PlacementSession {
  /** Attach placement interactions to the rendered chart. */
  attach(svg: SVGSVGElement, layout: ChartLayout): void;
  /** Detach the current render's interactions. */
  detach(): void;
  /** Store the host's armed tool without notifying the host. */
  setTool(tool: AnnotationPlacementTool | null): void;
  /** Return the armed tool, or null. */
  getTool(): AnnotationPlacementTool | null;
  /** Release the session's resources. */
  destroy(): void;
}

/** Create one-shot placement. Faceted panels without inversions stay armed without placing. */
export function createPlacementSession(deps: {
  root: HTMLElement;
  emit: (gesture: GestureEdit) => void;
  onToolChange: (tool: AnnotationPlacementTool | null) => void;
}): PlacementSession {
  let tool: AnnotationPlacementTool | null = null;
  let attached: { svg: SVGSVGElement; layout: ChartLayout } | undefined;
  let previousFocus: Element | null = null;
  let surface: SVGRectElement | undefined;
  let live: HTMLDivElement | undefined;
  let preview: SVGRectElement | undefined;
  let cursor: SVGGElement | undefined;
  let from: PlacementPoint | undefined;
  let keyboardStart: PlacementPoint | undefined;
  let stopInput: (() => void) | undefined;
  let editor: { destroy(): void } | undefined;
  let stopEditor: (() => void) | undefined;

  function clearGesture(): void {
    preview?.remove();
    preview = undefined;
    keyboardStart = undefined;
    from = undefined;
    stopEditor?.();
    stopEditor = undefined;
    editor?.destroy();
    editor = undefined;
  }
  function removeSurface(): void {
    stopInput?.();
    stopInput = undefined;
    clearGesture();
    cursor?.remove();
    cursor = undefined;
    surface?.remove();
    surface = undefined;
    live?.remove();
    live = undefined;
    deps.root.classList.remove('oc-chart--placing');
  }
  function setTool(value: AnnotationPlacementTool | null): void {
    removeSurface();
    if (value && !tool) previousFocus = document.activeElement;
    tool = value;
    if (tool && attached) arm();
    if (!tool) {
      if (
        previousFocus?.isConnected &&
        'focus' in previousFocus &&
        typeof previousFocus.focus === 'function'
      )
        previousFocus.focus();
      previousFocus = null;
    }
  }
  function disarm(): void {
    setTool(null);
    deps.onToolChange(null);
  }
  function showPreview(start: PlacementPoint, to: PlacementPoint): void {
    preview?.remove();
    preview = undefined;
    const axis =
      attached && tool ? placementRangeAxis(attached.layout, tool, start, to) : undefined;
    if (attached && axis)
      preview = drawRangePreview(attached.svg, attached.layout, start, to, axis);
  }
  function openEditor(to: PlacementPoint, start?: PlacementPoint): void {
    if (editor) return;
    const annotation =
      attached && tool ? placementAnnotation(attached.layout, tool, to, start) : undefined;
    if (!annotation || !attached) return;
    const position = preview
      ? { x: Number(preview.getAttribute('x')), y: Number(preview.getAttribute('y')) }
      : to;
    const complete = (text: string) => {
      clearGesture();
      if (annotation.type === 'text' && !text) {
        surface?.focus();
        return;
      }
      const value =
        annotation.type === 'text'
          ? { ...annotation, text }
          : { ...annotation, ...(text ? { label: text } : {}) };
      // The host may synchronously update the chart in onEdit.
      setTool(null);
      deps.emit({ type: 'add', annotation: value });
      deps.onToolChange(null);
    };
    editor = createTextEditOverlayAtPosition({
      container: deps.root,
      svg: attached.svg,
      position,
      onCommit: complete,
      onCancel: () => {
        if (annotation.type !== 'text') complete('');
        else {
          clearGesture();
          surface?.focus();
        }
      },
    });
    const keydown = (event: KeyboardEvent) => {
      if (!(event.target instanceof HTMLTextAreaElement)) return;
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        clearGesture();
        surface?.focus();
      } else if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        complete(event.target.value.trim());
      }
    };
    deps.root.addEventListener('keydown', keydown, true);
    stopEditor = () => deps.root.removeEventListener('keydown', keydown, true);
  }
  function wirePointer(target: SVGRectElement, svg: SVGSVGElement): () => void {
    const start = (event: MouseEvent | TouchEvent) => {
      if (editor) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      from = attached ? placementPoint(attached.svg, attached.layout, event) : undefined;
      event.stopPropagation();
    };
    target.addEventListener('mousedown', start);
    target.addEventListener('touchstart', start);
    const endpoint = (dx: number, dy: number) => {
      if (!from || !attached) return;
      const area = attached.layout.area;
      return {
        x: Math.max(area.x, Math.min(area.x + area.width, from.x + dx)),
        y: Math.max(area.y, Math.min(area.y + area.height, from.y + dy)),
      };
    };
    const stop = createDragHandler({
      element: target,
      svg,
      threshold: 3,
      setDragging: (dragging) => {
        if (!dragging) target.style.cursor = '';
      },
      onMove: (dx, dy) => {
        const to = endpoint(dx, dy);
        if (to && from && tool?.type === 'range') showPreview(from, to);
      },
      onEnd: (dx, dy, moved) => {
        const to = endpoint(dx, dy);
        if (to && (tool?.type !== 'range' || moved)) {
          if (tool?.type === 'range' && from) showPreview(from, to);
          openEditor(to, from);
        } else clearGesture();
      },
      onCancel: clearGesture,
    });
    return () => {
      stop();
      target.removeEventListener('mousedown', start);
      target.removeEventListener('touchstart', start);
    };
  }
  function arm(): void {
    if (!attached || !tool) return;
    const { svg, layout } = attached;
    const target = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    for (const [key, value] of Object.entries({
      ...layout.area,
      class: PLACEMENT_SURFACE_CLASS,
      fill: 'transparent',
      'pointer-events': 'all',
      tabindex: '0',
      role: 'application',
      'aria-label': placementArmMessage(tool.type),
    }))
      target.setAttribute(key, String(value));
    surface = target;
    svg.append(target);
    deps.root.classList.add('oc-chart--placing');
    live = document.createElement('div');
    live.className = 'oc-sr-only';
    live.setAttribute('aria-live', 'polite');
    live.textContent = placementArmMessage(tool.type);
    deps.root.append(live);
    const stopPointer = wirePointer(target, svg);
    const stopKeyboard = wirePlacementKeyboard(target, {
      layout,
      live,
      rangeAxis: () =>
        keyboardStart && tool
          ? placementRangeAxis(layout, tool, keyboardStart, keyboardStart)
          : undefined,
      move: (point) => {
        cursor?.remove();
        cursor = drawPlacementCursor(svg, point.x, point.y);
        cursor.setAttribute('stroke', layout.theme.colors.text);
        if (keyboardStart) showPreview(keyboardStart, point);
      },
      enter: (point) => {
        if (tool?.type !== 'range') openEditor(point);
        else if (!keyboardStart) keyboardStart = { ...point };
        else {
          showPreview(keyboardStart, point);
          openEditor(point, keyboardStart);
        }
      },
      escape: () => {
        if (from || keyboardStart) {
          svg.dispatchEvent(new Event('oc-cancel-drag'));
          clearGesture();
        } else disarm();
      },
    });
    const shield = (event: Event) => event.stopPropagation();
    for (const name of ['click', 'dblclick', 'mouseover']) target.addEventListener(name, shield);
    stopInput = () => {
      stopPointer();
      stopKeyboard();
    };
    target.focus();
  }
  return {
    attach(svg, layout) {
      removeSurface();
      attached = { svg, layout };
      if (tool) arm();
    },
    detach() {
      removeSurface();
      attached = undefined;
    },
    setTool,
    getTool: () => tool,
    destroy() {
      setTool(null);
      attached = undefined;
    },
  };
}

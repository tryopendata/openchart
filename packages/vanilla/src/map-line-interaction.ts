import type { GeoMapLayout, TooltipContent } from '@opendata-ai/openchart-core';
import type { NavigableMark } from './interactions/mark-navigation';
import type { GeoMapMarkEvent } from './map-mount';

interface LineInteractionDeps {
  /** Shows the line's tooltip at a pointer or keyboard event's coordinates. */
  showTooltipAt: (content: () => TooltipContent | undefined, event: MouseEvent) => void;
  /** Clears the tooltip and the mount's current hover state. */
  hideTooltip: () => void;
  /** Reads the active mark's leave handler across features, lines and points. */
  getActiveLeave: () => (() => void) | null;
  /** Registers the active mark's leave handler, or clears it on leave. */
  setActiveLeave: (leave: (() => void) | null) => void;
  /**
   * Records the hovered line so it can be restored after a render.
   * @param line The hovered SVG group.
   * @param pointer False means keyboard focus restores hover without a synthetic pointer enter.
   */
  setHoveredLine: (line: Element, pointer: boolean) => void;
  /** Raises the line within its paint group when entrance animation permits. */
  raise: (line: Element) => void;
  /** Returns a raised line to its original paint order. */
  restoreOrder: (line: Element) => void;
  /** Reports line hover, or null when it ends. */
  onMarkHover?: (event: GeoMapMarkEvent | null) => void;
  /** Reports activation by pointer click or keyboard. */
  onMarkClick?: (event: GeoMapMarkEvent) => void;
  /** Collects keyboard navigation entries for the mount to wire in order. */
  navigation: NavigableMark[];
}

interface CapturedLineHover {
  /** The line key on the previous SVG. */
  key: string;
  /** The previous view ID, or null for the unscoped root. */
  viewId: string | null;
  /** The tooltip position in mount-relative layout coordinates. */
  anchor: { x: number; y: number };
  /** True for pointer hover. Keyboard hover returns through focus restoration. */
  pointer: boolean;
  /** Whether the tooltip was open when the hover was captured. */
  tooltipVisible: boolean;
}

interface RestoreLineHoverDeps {
  /** Projects the captured tooltip anchor into viewport coordinates. */
  pointerPosition: (anchor: CapturedLineHover['anchor']) => { clientX: number; clientY: number };
  /** Checks whether an enter or focus event restored hover to this line. */
  isHovered: (line: Element) => boolean;
  /** Lets the mount remove the pending document listener when hover is cleared. */
  setPointerCleanup: (cleanup: (() => void) | null) => void;
  /** Hides the tooltip and stops refreshing it while preserving the line highlight. */
  dismissTooltip: () => void;
}

/** Adjusts captured root line focus to the next SVG's view scope. */
export function scopeLineFocusKey(key: string | null, hasViews: boolean): string | null {
  if (key?.startsWith('line:') && hasViews) return `view:root:${key}`;
  if (key?.startsWith('view:root:line:') && !hasViews) return key.slice('view:root:'.length);
  return key;
}

/**
 * Restores the surviving line after keyboard focus has been restored. Pointer hover
 * checks the first real mouse move because a stroke that moved during rendering may
 * never receive a native leave. Returns whether the line regained hover.
 */
export function restoreLineHover(
  svg: SVGElement,
  captured: CapturedLineHover,
  deps: RestoreLineHoverDeps,
): boolean {
  const line = [...svg.querySelectorAll('.oc-map-line')].find((el) => {
    if (el.getAttribute('data-line-key') !== captured.key) return false;
    const viewId = el.closest('[data-geo-view-id]')?.getAttribute('data-geo-view-id');
    return (viewId ?? 'root') === (captured.viewId ?? 'root');
  });
  const hit = line?.querySelector('.oc-map-line-hit');
  if (!line || !hit) return false;

  if (captured.pointer) {
    const coords = deps.pointerPosition(captured.anchor);
    hit.dispatchEvent(new MouseEvent('mouseenter', coords));
    // Focus restoration may already have entered the group at its centre.
    hit.dispatchEvent(new MouseEvent('mousemove', coords));
    const doc = hit.ownerDocument;
    const cleanup = () => {
      doc.removeEventListener('mousemove', checkPointer, true);
      deps.setPointerCleanup(null);
    };
    const checkPointer = (event: MouseEvent) => {
      // A rebuild during mouseenter can finish the same move on the host.
      if (
        event.target !== hit &&
        event.clientX === coords.clientX &&
        event.clientY === coords.clientY
      )
        return;
      cleanup();
      if (event.target !== hit) hit.dispatchEvent(new MouseEvent('mouseleave'));
    };
    doc.addEventListener('mousemove', checkPointer, true);
    deps.setPointerCleanup(cleanup);
  }

  const restored = deps.isHovered(line);
  if (restored && !captured.tooltipVisible) deps.dismissTooltip();
  return restored;
}

/**
 * Wires pointer hover and activation for each line and appends its keyboard entry.
 * The returned cleanup removes the pointer listeners. The mount owns the navigation entries.
 */
export function wireLineInteractions(
  svg: SVGElement,
  layout: GeoMapLayout,
  deps: LineInteractionDeps,
): () => void {
  const cleanups: Array<() => void> = [];
  const marksByKey = new Map(layout.lineMarks.map((mark) => [mark.key, mark]));
  const marksByView = new Map(
    layout.views?.map((view) => [
      view.viewId,
      new Map(view.lineMarks?.map((mark) => [mark.key, mark])),
    ]),
  );

  for (const line of svg.querySelectorAll('.oc-map-line')) {
    const key = line.getAttribute('data-line-key');
    const hit = line.querySelector<SVGPathElement>('.oc-map-line-hit');
    if (key === null || !hit) continue;

    const viewId = line.closest('[data-geo-view-id]')?.getAttribute('data-geo-view-id');
    const mark = (viewId ? marksByView.get(viewId) : marksByKey)?.get(key);
    const scope = viewId ? { viewId } : {};
    const tooltipContent = () => layout.tooltipDescriptors.get(`line:${key}`);

    function follow(event: MouseEvent) {
      if (deps.getActiveLeave() !== leave) return;
      deps.setHoveredLine(line, true);
      deps.showTooltipAt(tooltipContent, event);
    }

    function enter(event: MouseEvent) {
      const activeLeave = deps.getActiveLeave();
      // Re-appending the group can send another enter to its stroke.
      if (activeLeave === leave) return;
      activeLeave?.();
      deps.setActiveLeave(leave);
      deps.setHoveredLine(line, event.type !== 'focus');
      // Moving a focused SVG group drops keyboard focus.
      if (line.ownerDocument.activeElement !== line) deps.raise(line);
      line.classList.add('oc-map-line--hover');
      deps.showTooltipAt(tooltipContent, event);
      if (mark) deps.onMarkHover?.({ kind: 'line', ...scope, id: mark.key, data: mark.data });
    }

    function leave() {
      if (deps.getActiveLeave() !== leave) return;
      deps.setActiveLeave(null);
      line.classList.remove('oc-map-line--hover');
      deps.restoreOrder(line);
      deps.hideTooltip();
      deps.onMarkHover?.(null);
    }

    function activate() {
      if (mark) deps.onMarkClick?.({ kind: 'line', ...scope, id: mark.key, data: mark.data });
    }

    deps.navigation.push({
      element: line,
      key: viewId ? `view:${viewId}:line:${key}` : `line:${key}`,
      enter,
      leave,
      activate,
    });
    hit.addEventListener('mouseenter', enter);
    hit.addEventListener('mousemove', follow);
    hit.addEventListener('mouseleave', leave);
    hit.addEventListener('click', activate);
    cleanups.push(() => {
      hit.removeEventListener('mouseenter', enter);
      hit.removeEventListener('mousemove', follow);
      hit.removeEventListener('mouseleave', leave);
      hit.removeEventListener('click', activate);
    });
  }

  return () => {
    for (const cleanup of cleanups) cleanup();
  };
}

import type { GeoMapLayout, TooltipContent } from '@opendata-ai/openchart-core';
import type { NavigableMark } from './interactions/mark-navigation';
import type { GeoMapMarkEvent } from './map-mount';

interface LineInteractionDeps {
  showTooltipAt: (content: () => TooltipContent | undefined, event: MouseEvent) => void;
  hideTooltip: () => void;
  getActiveLeave: () => (() => void) | null;
  setActiveLeave: (leave: (() => void) | null) => void;
  setHoveredLine: (line: Element, pointer: boolean) => void;
  raise: (line: Element) => void;
  restoreOrder: (line: Element) => void;
  onMarkHover?: (event: GeoMapMarkEvent | null) => void;
  onMarkClick?: (event: GeoMapMarkEvent) => void;
  navigation: NavigableMark[];
}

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

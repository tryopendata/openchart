/**
 * Tooltip manager: creates and positions a floating tooltip element.
 *
 * Shows tooltip content near the mouse/touch position with viewport
 * edge avoidance via @floating-ui/dom. Touch support via tap-to-show,
 * tap-outside-to-hide.
 */

import type { Placement } from '@floating-ui/dom';
import { computePosition, flip, offset, platform, shift } from '@floating-ui/dom';
import type { TooltipContent } from '@opendata-ai/openchart-core';
import { layoutScale } from './layout-size';

export interface TooltipShowOptions {
  /**
   * Floating-ui placement. Defaults to 'bottom-start' for mark hover
   * (the legacy behavior). Line/area snap-tooltips pass 'right-start'
   * so the card sits beside the snapped point and flips to 'left-start'
   * via the flip middleware when crowding the right edge.
   */
  placement?: Placement;
}

/**
 * Content accepted by {@link TooltipManager.show}. A structured
 * {@link TooltipContent} is rendered by the manager; `{ text }` is inserted as
 * plain text (escaped via textContent); `{ element }` is a caller-owned node
 * trusted verbatim (the host owns sanitization).
 */
export type TooltipInput = TooltipContent | { text: string } | { element: HTMLElement };

export interface TooltipManager {
  /** Show content at a screen-pixel offset from the container’s border box. */
  show(content: TooltipInput, x: number, y: number, opts?: TooltipShowOptions): void;
  /**
   * Re-anchor the open tooltip using the same coordinates as show().
   *
   * The 3D graph re-anchors on every engine tick and every camera change, and
   * `show()` would re-run the host formatter and rewrite the DOM at frame rate
   * for content that has not changed.
   */
  move(x: number, y: number, opts?: TooltipShowOptions): void;
  /** Hide the tooltip. */
  hide(): void;
  /** Remove the tooltip element and clean up event listeners. */
  destroy(): void;
}

const TOOLTIP_OFFSET = 12;

/**
 * Create a tooltip manager attached to a container element.
 *
 * The manager creates a floating div positioned relative to the container.
 * Content is rendered as a title line with optional color indicator,
 * followed by a compact list of field-value pairs.
 *
 * @param container - The parent element for the tooltip.
 * @returns TooltipManager with show/hide/destroy methods.
 */
export function createTooltipManager(container: HTMLElement): TooltipManager {
  const tooltip = document.createElement('div');
  tooltip.className = 'oc-tooltip';
  tooltip.setAttribute('role', 'tooltip');

  const positionStyle = getComputedStyle(container).position;
  if (!positionStyle || positionStyle === 'static') container.style.position = 'relative';
  container.appendChild(tooltip);

  // Track last content to skip innerHTML when only position changes
  let lastContentKey = '';
  // Generation counter to discard stale async position callbacks
  let currentPositionId = 0;

  // Hide on tap-outside for touch devices
  const handleDocumentTouch = (e: Event): void => {
    if (!container.contains(e.target as Node)) {
      hide();
    }
  };
  document.addEventListener('touchstart', handleDocumentTouch);

  // WCAG 1.4.13: hover-triggered content must be dismissible without moving
  // the pointer. Document-level so it works while hovering, when the chart
  // container does not have keyboard focus.
  const handleDocumentKeydown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && tooltip.style.display === 'block') {
      hide();
    }
  };
  document.addEventListener('keydown', handleDocumentKeydown);

  function show(input: TooltipInput, x: number, y: number, opts?: TooltipShowOptions): void {
    // Custom-element form: trusted verbatim (host owns sanitization).
    if ('element' in input) {
      lastContentKey = '';
      tooltip.replaceChildren(input.element);
      position(x, y, opts);
      return;
    }
    // Plain-text form: escaped via textContent, never innerHTML.
    if ('text' in input) {
      lastContentKey = '';
      tooltip.textContent = input.text;
      position(x, y, opts);
      return;
    }

    const content = input;
    // Fast content identity check: title + field count + first/last field values
    // Includes the emphasized row: moving the pointer between series at the
    // same x changes only which row is bold, and the fast path would skip it.
    const emphasisIndex = content.fields.findIndex((f) => f.emphasis);
    const contentKey = `${content.title}|${content.fields.length}|${content.fields[0]?.value}|${content.fields[content.fields.length - 1]?.value}|${emphasisIndex}`;

    if (contentKey !== lastContentKey) {
      lastContentKey = contentKey;

      const parts: HTMLElement[] = [];

      // Multi-series tooltips put a swatch on each row instead of in the
      // header, so detect that case once.
      const colorRowCount = content.fields.filter((f) => f.color && f.role !== 'total').length;
      const perRowSwatches = colorRowCount > 1;

      // Title row: header dot only when there's a single color (single-series)
      if (content.title) {
        const titleColor = perRowSwatches ? undefined : content.fields.find((f) => f.color)?.color;
        const header = createElement('div', 'oc-tooltip-header');
        if (titleColor) header.append(createSwatch('oc-tooltip-dot', titleColor));
        header.append(createElement('span', 'oc-tooltip-title', content.title));
        parts.push(header);
      }

      // Field rows
      if (content.fields.length > 0) {
        const body = createElement('div', 'oc-tooltip-body');
        for (const field of content.fields) {
          let rowClass = 'oc-tooltip-row';
          if (field.emphasis) rowClass += ' oc-tooltip-row--emphasis';
          if (field.role === 'total') rowClass += ' oc-tooltip-row--total';
          const label = createElement('span', 'oc-tooltip-label');
          if (perRowSwatches && field.color) {
            label.append(createSwatch('oc-tooltip-row-swatch', field.color));
          }
          label.append(field.label);
          const row = createElement('div', rowClass);
          row.append(label, createElement('span', 'oc-tooltip-value', field.value));
          body.append(row);
        }
        parts.push(body);
      }

      tooltip.replaceChildren(...parts);
    }

    position(x, y, opts);
  }

  /** Show and position the tooltip at a container-relative coordinate. */
  function position(x: number, y: number, opts?: TooltipShowOptions): void {
    tooltip.style.display = 'block';

    // Keep the tooltip in the container so it inherits the theme. Run Floating
    // UI's collision middleware in screen space, then divide the offsets by
    // the container's scale before writing layout-space CSS positions.
    const positionId = ++currentPositionId;
    const rect = container.getBoundingClientRect();
    const scale = layoutScale(container);
    const anchor = new DOMRect(rect.left + x, rect.top + y, 0, 0);
    const virtualRef = { contextElement: container, getBoundingClientRect: () => anchor };

    computePosition(virtualRef, tooltip, {
      placement: opts?.placement ?? 'bottom-start',
      middleware: [
        offset(
          ({ placement }) => TOOLTIP_OFFSET * (/^(top|bottom)/.test(placement) ? scale.y : scale.x),
        ),
        flip(),
        shift({ padding: 8 }),
      ],
      platform: {
        ...platform,
        getElementRects() {
          const { width, height } = tooltip.getBoundingClientRect();
          return { reference: anchor, floating: { x: 0, y: 0, width, height } };
        },
        convertOffsetParentRelativeRectToViewportRelativeRect: ({ rect }) => rect,
        getScale: () => ({ x: 1, y: 1 }),
      },
    }).then(({ x: fx, y: fy }) => {
      if (positionId !== currentPositionId) return;
      tooltip.style.left = `${(fx - rect.left) / scale.x - container.clientLeft + container.scrollLeft}px`;
      tooltip.style.top = `${(fy - rect.top) / scale.y - container.clientTop + container.scrollTop}px`;
    });
  }

  /** Re-anchor the tooltip at a new coordinate, leaving its content alone. */
  function move(x: number, y: number, opts?: TooltipShowOptions): void {
    // `position()` unhides the element, so moving a hidden tooltip would put
    // whatever content was last rendered back on screen. A move only ever
    // re-anchors something already visible.
    if (tooltip.style.display !== 'block') return;
    position(x, y, opts);
  }

  function hide(): void {
    currentPositionId++;
    tooltip.style.display = 'none';
    lastContentKey = '';
  }

  function destroy(): void {
    currentPositionId++;
    document.removeEventListener('touchstart', handleDocumentTouch);
    document.removeEventListener('keydown', handleDocumentKeydown);
    if (tooltip.parentNode) {
      tooltip.parentNode.removeChild(tooltip);
    }
  }

  return { show, move, hide, destroy };
}

/** Create an element with a class and optional text content. Text is never parsed as HTML. */
function createElement(tag: 'div' | 'span', className: string, text?: string): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/**
 * Create a color swatch. The color goes through the CSSOM, so a value the parser rejects
 * leaves the background empty and cannot add declarations.
 */
function createSwatch(className: string, color: string): HTMLElement {
  const swatch = createElement('span', className);
  swatch.style.background = color;
  return swatch;
}

import type { ChartLayout, TooltipContent, TooltipField } from '@opendata-ai/openchart-core';
import { sharedTooltipFields } from '@opendata-ai/openchart-engine';
import type { TooltipManager } from '../tooltip';
import type { HoverEmphasis } from './hover-emphasis';
import {
  findNearestX,
  markAtSlice,
  type SeriesGroup,
  type SeriesPoint,
  type SliceIndex,
  screenGeometry,
  sliceAtPointer,
} from './slice-index';

export { isTrendObservation } from './slice-index';

/** Snap dot radius. */
const SNAP_DOT_RADIUS = 4.5;

export interface CrosshairController {
  /** Remove all listeners. */
  cleanup(): void;
  /** Number of snap positions along x. With independent x, those of the current layer. */
  readonly snapCount: number;
  /**
   * The snap index currently shown, or -1 when nothing is. Pointer and keyboard
   * share it, so stepping with the arrow keys resumes from wherever the pointer
   * left off instead of restarting at the first x.
   */
  readonly currentIndex: number;
  /** A single group can supply several rows in the slice tooltip. */
  readonly emphasisKey: string | null;
  /** Observation and series currently selected by keyboard navigation. */
  readonly focusedMark: { markId: string; datum: Record<string, unknown>; series: string } | null;
  /** Show the slice at a snap index (wraps). Used by keyboard nav. */
  stepTo(index: number): void;
  /** Restore a surviving date and any raised series after a sequence reflow. */
  restoreSlice(field: string, value: unknown, emphasis: string | null): void;
  /** Cycle the emphasized series at the current x by `delta` (wraps). */
  cycleSeries(delta: number): void;
  /** Re-show the current slice. */
  showCurrent(): void;
  /**
   * Hide crosshair, dots, tooltip and emphasis. Pass `true` to also forget the
   * current snap index (Escape / blur, where the reader has left the chart).
   */
  hide(resetIndex?: boolean): void;
}

function buildSliceTooltip(
  hits: Array<{ group: SeriesGroup; point: SeriesPoint }>,
  emphasisKey: string | null,
  independentX: boolean,
): TooltipContent | null {
  if (hits.length === 0) return null;

  const title = hits[0].point.tooltip?.title;
  const fields: TooltipField[] = [];
  // With two x axes the pointer's position no longer says which value this is. The field is absent
  // when the title already shows x, unless the author listed it.
  const x = independentX && hits[0].point.tooltip?.fields.find((f) => f.role === 'x');
  if (x) fields.push({ ...x, color: undefined });

  const isMulti = hits.length > 1;
  const seriesCounts = new Map<string, number>();
  for (const { group } of hits)
    seriesCounts.set(group.seriesKey, (seriesCounts.get(group.seriesKey) ?? 0) + 1);
  // The stack total is precomputed per x by the engine and carried on every
  // layer's row; take the first one and append it once, below the series rows.
  let total: TooltipField | undefined;

  for (const { group, point } of hits) {
    const tip = point.tooltip;
    if (!tip) continue;
    if (!total) total = tip.fields.find((f) => f.role === 'total');
    const selected = sharedTooltipFields(tip);
    for (const field of selected) {
      const identifySeries = isMulti && group.seriesKey !== '__default__';
      fields.push({
        ...field,
        label: identifySeries
          ? (seriesCounts.get(group.seriesKey) ?? 0) > 1 ||
            selected.length > 1 ||
            field.source?.tooltipIndex !== undefined
            ? `${group.seriesKey} · ${field.label}`
            : group.seriesKey
          : field.label,
        color: field.color ?? group.color,
        ...(emphasisKey === group.key ? { emphasis: true } : {}),
      });
    }
  }

  if (fields.length === 0) return null;
  // A total only reads as a total when there is more than one row to add up.
  if (total && isMulti) fields.push(total);
  return { title, fields };
}

/**
 * Wire snap-to-x multi-series tooltip events for line/area charts.
 * On mousemove over the chart area we find the nearest x in the union of all
 * series, render one snap dot per series at that x, and show one merged
 * tooltip listing every series' value.
 *
 * Returns a controller so keyboard navigation can drive the same crosshair,
 * or `null` when the chart has no snap overlay (bars, pies, scatter).
 */
export function wireVoronoiTooltipEvents(
  svg: SVGElement,
  layout: ChartLayout,
  tooltipManager: TooltipManager,
  slices: SliceIndex | null,
  emphasis?: HoverEmphasis,
): CrosshairController | null {
  const overlay = svg.querySelector('[data-voronoi-overlay]');
  if (!overlay || !slices?.groups.length) return null;

  const { groups, layers } = slices;
  // The layer the slice reads. The pointer and ArrowUp/Down move it when x is independent.
  let active = layers[0];
  if (active.snapXs.length === 0) return null;

  const crosshair = svg.querySelector('[data-crosshair]') as SVGLineElement | null;
  const dotsLayer = svg.querySelector('[data-snap-dots]') as SVGGElement | null;

  const dots: SVGCircleElement[] = [];
  if (dotsLayer) {
    while (dotsLayer.firstChild) dotsLayer.removeChild(dotsLayer.firstChild);
    for (const group of groups) {
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('r', String(SNAP_DOT_RADIUS));
      circle.setAttribute('fill', layout.theme.colors.background);
      circle.setAttribute('stroke', group.color);
      circle.setAttribute('stroke-width', '2');
      circle.setAttribute('pointer-events', 'none');
      circle.style.display = 'none';
      dotsLayer.appendChild(circle);
      dots.push(circle);
    }
  }

  // Current snapped x index and the series raised at it, shared by pointer and
  // keyboard so ArrowUp/Down picks up where the pointer left off.
  let currentIndex = -1;
  let currentEmphasis: string | null = null;

  /** Draw crosshair, dots and tooltip for one snapped x. */
  function showAt(
    snappedX: number,
    emphasisKey: string | null,
    geometry: ReturnType<typeof screenGeometry>,
  ): boolean {
    const hits: Array<{ group: SeriesGroup; point: SeriesPoint }> = [];
    let anchorY = 0;
    let anchorCount = 0;
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i];
      const point = active.members.has(group) ? group.pointsByX.get(snappedX) : undefined;
      const dot = dots[i];
      if (point) {
        hits.push({ group, point });
        anchorY += point.y;
        anchorCount += 1;
        if (dot) {
          dot.setAttribute('cx', String(point.x));
          dot.setAttribute('cy', String(point.y));
          dot.style.display = '';
        }
      } else if (dot) {
        dot.style.display = 'none';
      }
    }

    if (crosshair) {
      crosshair.setAttribute('x1', String(snappedX));
      crosshair.setAttribute('x2', String(snappedX));
      crosshair.style.display = '';
    }

    currentEmphasis = emphasisKey;
    const emphasizedGroup = groups.find((group) => group.key === emphasisKey);
    if (emphasizedGroup) {
      emphasis?.setMark(markAtSlice(svg, emphasizedGroup, snappedX));
    } else emphasis?.clear();

    const tooltip = buildSliceTooltip(hits, emphasisKey, layout.independentX === true);
    if (!tooltip) return false;

    const containerAnchorX = geometry.x + snappedX * geometry.scaleX;
    const containerAnchorY =
      geometry.y + (anchorCount > 0 ? (anchorY / anchorCount) * geometry.scaleY : 0);
    tooltipManager.show(tooltip, containerAnchorX, containerAnchorY, {
      placement: 'right',
    });
    return true;
  }

  /** Series keys present at a snapped x, in draw order. */
  function keysAt(snappedX: number): string[] {
    const keys: string[] = [];
    for (const group of active.groups) {
      if (group.pointsByX.has(snappedX)) keys.push(group.key);
    }
    return keys;
  }

  const positionAtPointer = (clientX: number, clientY: number) => {
    const geometry = screenGeometry(svg);
    const hit = sliceAtPointer(slices, clientX, clientY, geometry);
    if (!hit) return;
    active = hit.layer;
    currentIndex = active.snapXs.indexOf(hit.snappedX);
    showAt(hit.snappedX, hit.group?.key ?? null, geometry);
  };

  const handleMouseMove = (event: Event) => {
    const { clientX, clientY } = event as MouseEvent;
    positionAtPointer(clientX, clientY);
  };

  const hideAll = (resetIndex = false) => {
    if (crosshair) crosshair.style.display = 'none';
    for (const dot of dots) dot.style.display = 'none';
    tooltipManager.hide();
    currentEmphasis = null;
    if (resetIndex) {
      currentIndex = -1;
      active = layers[0];
    }
    emphasis?.clear();
  };

  // Listeners get the arity-0 wrapper: passing hideAll straight to
  // addEventListener would hand the Event object to `resetIndex`.
  const hideOnPointerOut = () => hideAll();

  /** Show the slice at a snap index (wraps). Shared by pointer and keyboard. */
  function stepTo(index: number, emphasisKey = currentEmphasis): void {
    const { snapXs } = active;
    if (snapXs.length === 0) return;
    const wrapped = ((index % snapXs.length) + snapXs.length) % snapXs.length;
    currentIndex = wrapped;
    const snappedX = snapXs[wrapped];
    // Keep the raised series across steps when it still has a point here.
    const keys = keysAt(snappedX);
    const keep = emphasisKey && keys.includes(emphasisKey) ? emphasisKey : null;
    showAt(snappedX, keep, screenGeometry(svg));
  }

  const handleTouch = (e: Event) => {
    const te = e as TouchEvent;
    if (te.touches.length === 0) return;
    const t = te.touches[0];
    positionAtPointer(t.clientX, t.clientY);
  };

  overlay.addEventListener('mousemove', handleMouseMove);
  overlay.addEventListener('mouseleave', hideOnPointerOut);
  overlay.addEventListener('touchstart', handleTouch, { passive: true });
  overlay.addEventListener('touchmove', handleTouch, { passive: true });
  overlay.addEventListener('touchend', hideOnPointerOut);

  return {
    cleanup() {
      overlay.removeEventListener('mousemove', handleMouseMove);
      overlay.removeEventListener('mouseleave', hideOnPointerOut);
      overlay.removeEventListener('touchstart', handleTouch);
      overlay.removeEventListener('touchmove', handleTouch);
      overlay.removeEventListener('touchend', hideOnPointerOut);
    },
    get snapCount() {
      return active.snapXs.length;
    },
    get currentIndex() {
      return currentIndex;
    },
    get emphasisKey() {
      return currentEmphasis;
    },
    get focusedMark() {
      if (currentIndex < 0) return null;
      const x = active.snapXs[currentIndex];
      const candidates = active.groups.filter((group) => group.pointsByX.has(x));
      const group =
        candidates.find((candidate) => candidate.key === currentEmphasis) ?? candidates[0];
      const point = group?.pointsByX.get(x);
      return group && point
        ? { markId: point.markId ?? group.markId, datum: point.datum, series: group.seriesKey }
        : null;
    },
    stepTo,
    restoreSlice(field, value, emphasis) {
      const index = active.snapXs.findIndex((x) =>
        active.groups.some(
          (group) =>
            (!emphasis || group.key === emphasis) && group.pointsByX.get(x)?.datum[field] === value,
        ),
      );
      if (index >= 0) stepTo(index, emphasis);
    },
    cycleSeries(delta: number) {
      if (currentIndex < 0) {
        stepTo(0);
        return;
      }
      let snappedX = active.snapXs[currentIndex];
      let keys = keysAt(snappedX);
      if (keys.length === 0) return;
      let at = currentEmphasis ? keys.indexOf(currentEmphasis) : -1;
      // Past the last series here, carry on into the next layer at its nearest x.
      if (layers.length > 1 && at >= 0 && !keys[at + delta]) {
        const next = layers.indexOf(active) + Math.sign(delta) + layers.length;
        active = layers[next % layers.length];
        snappedX = findNearestX(active.snapXs, snappedX) ?? active.snapXs[0];
        currentIndex = active.snapXs.indexOf(snappedX);
        keys = keysAt(snappedX);
        at = delta > 0 ? -1 : keys.length;
      }
      const next = (((at + delta) % keys.length) + keys.length) % keys.length;
      showAt(snappedX, keys[next], screenGeometry(svg));
    },
    showCurrent() {
      stepTo(currentIndex < 0 ? 0 : currentIndex);
    },
    hide(resetIndex?: boolean) {
      hideAll(resetIndex === true);
    },
  };
}

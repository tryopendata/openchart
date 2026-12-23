import type { ChartLayout, TooltipContent, TooltipField } from '@opendata-ai/openchart-core';
import { getRepresentativeColor } from '@opendata-ai/openchart-core';
import { sharedTooltipFields } from '@opendata-ai/openchart-engine';
import type { TooltipManager } from '../tooltip';
import type { HoverEmphasis } from './hover-emphasis';

/** Shapes that represent individual observations in the trend slice index. */
export function isTrendObservation(mark: ChartLayout['marks'][number]): boolean {
  return mark.type === 'point' || (mark.type === 'rule' && mark.markType === 'area');
}

interface SeriesPoint {
  x: number;
  y: number;
  datum: Record<string, unknown>;
  tooltip?: TooltipContent;
  markId?: string;
}

interface SeriesGroup {
  key: string;
  seriesKey: string;
  markId: string;
  color: string;
  pointsByX: Map<number, SeriesPoint>;
}

/**
 * Vertical distance from a series' point at which the pointer counts as being
 * "on" that series. Beyond it the crosshair and tooltip still track, but no
 * series is raised: without the threshold every crossing of the plot would
 * re-dim the whole chart on the way past.
 */
const EMPHASIS_PROXIMITY_PX = 18;

/**
 * How much farther from the pointer a layer's nearest x may be than the closest layer's, with
 * independent x. Past this the pointer is off the end of a short layer or in a gap between its
 * points, and another layer has a value here.
 */
const LAYER_SNAP_SLACK_PX = 40;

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

/** The series one slice can cover, and the x positions it stops at. */
interface SliceLayer {
  groups: SeriesGroup[];
  /** The same groups, for the lookup each pointer move makes per series. */
  members: ReadonlySet<SeriesGroup>;
  snapXs: number[];
}

function snapKey(x: number): number {
  return Math.round(x);
}

function collectSeriesGroups(layout: ChartLayout): SeriesGroup[] {
  // Dedupe within each leaf: area charts emit BOTH an AreaMark and a derived
  // LineMark per series. Without dedupe, single-series area charts show
  // "line-0" / "area-1" in the tooltip instead of the actual data fields.
  // Prefer the line mark (same logic as endpoint-labels).
  const byKey = new Map<string, SeriesGroup>();
  const connectedRows = new Map<string, Set<Record<string, unknown>>>();
  const markTypeByKey = new Map<string, 'line' | 'area'>();
  for (let i = 0; i < layout.marks.length; i++) {
    const mark = layout.marks[i];
    if ((mark.type === 'line' || mark.type === 'area') && mark.dataPoints?.length) {
      // compileLayer namespaces mark keys by original leaf index, independently
      // of paint order. Equal series names in separate leaves are distinct
      // evidence; a band's derived line still shares its leaf's series group.
      const scope = mark.key?.match(/^layer:\d+:/)?.[0] ?? '';
      const segmentOf = (point: { datum: Record<string, unknown>; segment?: unknown }) =>
        typeof point.segment === 'number' ? point.segment : 0;
      const segments = new Map<number, number>();
      for (const point of mark.dataPoints) {
        const segment = segmentOf(point);
        segments.set(segment, (segments.get(segment) ?? 0) + 1);
      }
      const connected = connectedRows.get(scope) ?? new Set<Record<string, unknown>>();
      for (const point of mark.dataPoints)
        if (segments.get(segmentOf(point))! > 1) connected.add(point.datum);
      connectedRows.set(scope, connected);
      const seriesKey = mark.seriesKey ?? '__default__';
      const key = `${scope}${seriesKey}`;
      const existingType = markTypeByKey.get(key);
      if (existingType === 'line' && mark.type === 'area') continue;
      const color = mark.type === 'line' ? mark.stroke : getRepresentativeColor(mark.fill);
      const pointsByX = new Map<number, SeriesPoint>();
      for (const dp of mark.dataPoints) {
        pointsByX.set(snapKey(dp.x), { ...dp });
      }
      byKey.set(key, { key, seriesKey, markId: `${mark.type}-${i}`, color, pointsByX });
      markTypeByKey.set(key, mark.type);
    }
  }
  // Semantic points and isolated area intervals share the trend slice index.
  // Authored point layers remain independent evidence.
  for (const [index, mark] of layout.marks.entries()) {
    if (
      (mark.type !== 'point' && !(mark.type === 'rule' && isTrendObservation(mark))) ||
      mark.aria.decorative
    )
      continue;
    const markId = `${mark.type}-${index}`;
    const scope = mark.key?.match(/^layer:\d+:/)?.[0] ?? '';
    const tooltip = layout.tooltipDescriptors.get(markId);
    if (!tooltip) continue;
    // Visible connected markers duplicate their trend observation. Dedupe
    // only within this leaf; another authored point layer remains evidence.
    if (connectedRows.get(scope)?.has(mark.data)) continue;
    const seriesKey = (mark.type === 'point' ? mark.seriesKey : undefined) ?? '__default__';
    let key = `${scope}${seriesKey}`;
    let group = byKey.get(key);
    const observationX = mark.type === 'point' ? mark.cx : mark.x1;
    const observationY = mark.type === 'point' ? mark.cy : (mark.y1 + mark.y2) / 2;
    const x = snapKey(observationX);
    // Separate observations at the same x remain independent evidence.
    if (group?.pointsByX.has(x) && group.pointsByX.get(x)!.datum !== mark.data) {
      key = `${key}:point:${mark.key ?? index}`;
      group = byKey.get(key);
    }
    if (!group) {
      group = {
        key,
        seriesKey,
        markId,
        color: mark.type === 'point' ? getRepresentativeColor(mark.fill) : mark.stroke,
        pointsByX: new Map(),
      };
      byKey.set(key, group);
    }
    group.pointsByX.set(x, { x: observationX, y: observationY, datum: mark.data, tooltip, markId });
  }
  return Array.from(byKey.values());
}

function collectSnapXs(groups: SeriesGroup[]): number[] {
  const seen = new Set<number>();
  for (const g of groups) {
    for (const k of g.pointsByX.keys()) seen.add(k);
  }
  return Array.from(seen).sort((a, b) => a - b);
}

function sliceLayer(groups: SeriesGroup[]): SliceLayer {
  return { groups, members: new Set(groups), snapXs: collectSnapXs(groups) };
}

/**
 * One layer holds every series, unless x is independent. Then the same pixel is a different value
 * on each x axis, so a slice covers the series of a single chart layer.
 */
function sliceLayers(layout: ChartLayout, groups: SeriesGroup[]): SliceLayer[] {
  if (!layout.independentX) return [sliceLayer(groups)];
  const byLeaf = new Map<string, SeriesGroup[]>();
  for (const group of groups) {
    const leaf = group.key.match(/^layer:\d+:/)?.[0] ?? '';
    byLeaf.set(leaf, [...(byLeaf.get(leaf) ?? []), group]);
  }
  return [...byLeaf].sort(([a], [b]) => a.localeCompare(b)).map(([, own]) => sliceLayer(own));
}

function findNearestX(sortedXs: number[], x: number): number | null {
  if (sortedXs.length === 0) return null;
  let lo = 0;
  let hi = sortedXs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sortedXs[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  const candidate = sortedXs[lo];
  if (lo > 0) {
    const prev = sortedXs[lo - 1];
    if (Math.abs(prev - x) < Math.abs(candidate - x)) return prev;
  }
  return candidate;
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
  emphasis?: HoverEmphasis,
): CrosshairController | null {
  const overlay = svg.querySelector('[data-voronoi-overlay]');
  if (!overlay) return null;

  const groups = collectSeriesGroups(layout);
  if (groups.length === 0) return null;

  const layers = sliceLayers(layout, groups);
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

  function screenGeometry() {
    const svgEl = svg as SVGSVGElement;
    const rect = svgEl.getBoundingClientRect();
    const container = svgEl.parentElement?.getBoundingClientRect() ?? rect;
    const viewBox = svgEl.viewBox?.baseVal;
    return {
      rect,
      x: rect.left - container.left,
      y: rect.top - container.top,
      scaleX: viewBox?.width && rect.width ? rect.width / viewBox.width : 1,
      scaleY: viewBox?.height && rect.height ? rect.height / viewBox.height : 1,
    };
  }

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
      emphasis?.setMark(
        svg.querySelector(
          `[data-mark-id="${emphasizedGroup.pointsByX.get(snappedX)?.markId ?? emphasizedGroup.markId}"]`,
        ),
      );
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

  /** The series drawn nearest to a height at a snapped x. */
  function nearestSeries({ groups }: SliceLayer, snappedX: number, svgY: number) {
    let key: string | null = null;
    let distance = Number.POSITIVE_INFINITY;
    for (const group of groups) {
      const point = group.pointsByX.get(snappedX);
      if (!point) continue;
      const dy = Math.abs(point.y - svgY);
      if (dy < distance) {
        distance = dy;
        key = group.key;
      }
    }
    return { key, distance };
  }

  const positionAt = (
    svgX: number,
    svgY: number,
    geometry: ReturnType<typeof screenGeometry>,
  ): boolean => {
    let snappedX: number | null = null;
    let nearest = { key: null as string | null, distance: Number.POSITIVE_INFINITY };
    const snaps = layers.map((layer) => findNearestX(layer.snapXs, svgX));
    const reach =
      Math.min(...snaps.map((x) => (x === null ? Number.POSITIVE_INFINITY : Math.abs(x - svgX)))) +
      LAYER_SNAP_SLACK_PX;
    for (const [index, layer] of layers.entries()) {
      const x = snaps[index];
      if (x === null || Math.abs(x - svgX) > reach) continue;
      const series = nearestSeries(layer, x, svgY);
      if (snappedX !== null && series.distance >= nearest.distance) continue;
      active = layer;
      snappedX = x;
      nearest = series;
    }
    if (snappedX === null) return false;
    currentIndex = active.snapXs.indexOf(snappedX);

    // Raise the series the pointer is actually near. Past the threshold the
    // slice still shows, with nothing dimmed.
    const emphasisKey = nearest.distance <= EMPHASIS_PROXIMITY_PX ? nearest.key : null;

    return showAt(snappedX, emphasisKey, geometry);
  };

  function positionAtPointer(clientX: number, clientY: number): void {
    const geometry = screenGeometry();
    const svgX = (clientX - geometry.rect.left) / geometry.scaleX;
    const svgY = (clientY - geometry.rect.top) / geometry.scaleY;
    positionAt(svgX, svgY, geometry);
  }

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
    showAt(snappedX, keep, screenGeometry());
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
      showAt(snappedX, keys[next], screenGeometry());
    },
    showCurrent() {
      stepTo(currentIndex < 0 ? 0 : currentIndex);
    },
    hide(resetIndex?: boolean) {
      hideAll(resetIndex === true);
    },
  };
}

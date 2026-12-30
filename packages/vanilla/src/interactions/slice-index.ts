/** Looks up the x position and series of a trend chart nearest to a point, from layout data alone. */
import type { ChartLayout, TooltipContent } from '@opendata-ai/openchart-core';
import { getRepresentativeColor } from '@opendata-ai/openchart-core';

/** Vertical distance from a series' point at which the pointer counts as being on that series. */
export const EMPHASIS_PROXIMITY_PX = 18;

/** One observation a slice can stop at. */
export interface SeriesPoint {
  x: number;
  y: number;
  datum: Record<string, unknown>;
  tooltip?: TooltipContent;
  /** Set when the observation has its own mark element, apart from the series'. */
  markId?: string;
}

/** The observations of one drawn series, keyed by rounded x. */
export interface SeriesGroup {
  key: string;
  seriesKey: string;
  markId: string;
  color: string;
  pointsByX: Map<number, SeriesPoint>;
}

/** The series one slice can cover, and the x positions it stops at. */
export interface SliceLayer {
  groups: SeriesGroup[];
  members: ReadonlySet<SeriesGroup>;
  snapXs: number[];
}

/** The slice at a point. `group` is null when no series is within `EMPHASIS_PROXIMITY_PX`. */
export interface SliceHit {
  layer: SliceLayer;
  snappedX: number;
  group: SeriesGroup | null;
}

/** Every trend series of a layout, ready for lookups in layout coordinates. */
export interface SliceIndex {
  groups: SeriesGroup[];
  layers: SliceLayer[];
  locate(x: number, y: number): SliceHit | null;
}

/**
 * How much farther from the pointer a layer's nearest x may be than the closest layer's, with
 * independent x. Past this the pointer is off the end of a short layer or in a gap between its
 * points, and another layer has a value here.
 */
const LAYER_SNAP_SLACK_PX = 40;

/** Shapes that represent individual observations in the trend slice index. */
export function isTrendObservation(mark: ChartLayout['marks'][number]): boolean {
  return mark.type === 'point' || (mark.type === 'rule' && mark.markType === 'area');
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

/** Find the closest stop, preferring the later one on ties. */
export function findNearestX(sortedXs: number[], x: number): number | null {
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

/** The series drawn nearest to a height at a snapped x. */
function nearestSeries({ groups }: SliceLayer, snappedX: number, svgY: number) {
  let nearest: SeriesGroup | null = null;
  let distance = Number.POSITIVE_INFINITY;
  for (const group of groups) {
    const point = group.pointsByX.get(snappedX);
    if (!point) continue;
    const dy = Math.abs(point.y - svgY);
    if (dy < distance) {
      distance = dy;
      nearest = group;
    }
  }
  return { group: nearest, distance };
}

/** Index a layout's lines, areas and points. */
export function createSliceIndex(layout: ChartLayout): SliceIndex {
  const groups = collectSeriesGroups(layout);
  const layers = sliceLayers(layout, groups);

  function locate(svgX: number, svgY: number): SliceHit | null {
    let hit: SliceHit | null = null;
    let distance = Number.POSITIVE_INFINITY;
    const snaps = layers.map((layer) => findNearestX(layer.snapXs, svgX));
    const reach =
      Math.min(...snaps.map((x) => (x === null ? Number.POSITIVE_INFINITY : Math.abs(x - svgX)))) +
      LAYER_SNAP_SLACK_PX;
    for (const [index, layer] of layers.entries()) {
      const x = snaps[index];
      if (x === null || Math.abs(x - svgX) > reach) continue;
      const series = nearestSeries(layer, x, svgY);
      if (hit && series.distance >= distance) continue;
      distance = series.distance;
      hit = { layer, snappedX: x, group: distance <= EMPHASIS_PROXIMITY_PX ? series.group : null };
    }
    return hit;
  }

  return { groups, layers, locate };
}

/** Measure the SVG in screen pixels and its offset from the tooltip container. */
export function screenGeometry(svg: SVGElement) {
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

/** Resolve the slice at a mouse or touch position using the current SVG scale. */
export function sliceAtPointer(
  index: SliceIndex,
  clientX: number,
  clientY: number,
  geometry: ReturnType<typeof screenGeometry>,
) {
  const svgX = (clientX - geometry.rect.left) / geometry.scaleX;
  const svgY = (clientY - geometry.rect.top) / geometry.scaleY;
  return index.locate(svgX, svgY);
}

/** An isolated observation has its own mark even when its series also has a path. */
export function markAtSlice(svg: SVGElement, group: SeriesGroup, snappedX: number): Element | null {
  const id = group.pointsByX.get(snappedX)?.markId ?? group.markId;
  return svg.querySelector(`[data-mark-id="${id}"]`);
}

/** Whether a mark element draws a whole series: a line or an area. */
export function isTrendMark(mark: Element | null): boolean {
  return /^(line|area)-/.test(mark?.getAttribute('data-mark-id') ?? '');
}

/** Whether an element is a line's or area's own shape, and not a label drawn with it. */
export function isTrendShape(element: Element): boolean {
  return isTrendMark(element.closest('[data-mark-id]')) && !element.closest('.oc-mark-label');
}

/**
 * The mark a pointer means, by the rule hover emphasis uses: a single observation directly under
 * it, else the series with a value nearby, else the line or area it is on. An area's fill can
 * reach under another series, so the nearby value outranks it.
 */
export function markAtPointer(
  svg: SVGElement,
  index: SliceIndex,
  event: MouseEvent,
): Element | null {
  const { clientX, clientY } = event;
  const geometry = screenGeometry(svg);
  if (!geometry.rect.width || !geometry.rect.height) return null;
  const under = document
    .elementsFromPoint?.(clientX, clientY)
    .find((element) => svg.contains(element.closest('[data-mark-id]')));
  const mark = under?.closest('[data-mark-id]') ?? null;
  if (under && !isTrendShape(under)) return mark;
  const hit = sliceAtPointer(index, clientX, clientY, geometry);
  return (hit?.group && markAtSlice(svg, hit.group, hit.snappedX)) ?? mark;
}

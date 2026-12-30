/** Looks up the x position and series of a trend chart nearest to a point, from layout data alone. */
import type { ChartLayout, TooltipContent } from '@opendata-ai/openchart-core';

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

/** Index a layout's lines, areas and points. */
export function createSliceIndex(_layout: ChartLayout): SliceIndex {
  throw new Error('not implemented');
}

/**
 * The mark element a click on the reader surface means: the mark under the pointer, else the
 * nearest series in reach. Null when neither exists.
 */
export function markAtPointer(
  _svg: SVGElement,
  _index: SliceIndex,
  _event: MouseEvent,
): Element | null {
  throw new Error('not implemented');
}

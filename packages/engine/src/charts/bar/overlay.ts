/**
 * Overlaid bars (`stack: 'overlay'`): the bars of a category share a baseline and the full band.
 * Longer bars paint first, so a shorter one is never covered, and fills are translucent so equal
 * bars and the bars behind stay visible. A label stays on the part of its bar no other bar hides.
 */
import type { RectMark } from '@opendata-ai/openchart-core';
import type { ResolvedScales } from '../../layout/scales';
import { paintOver } from './label-ink';

/** Shows a bar through the one on it while each bar still matches its legend color. */
const OVERLAY_FILL_OPACITY = 0.75;

const isHorizontal = (mark: RectMark) => mark.orient === 'horizontal';

function length(mark: RectMark): number {
  return isHorizontal(mark) ? mark.width : mark.height;
}

/** Whether a bar runs left of or below its baseline. */
function runsNegative(mark: RectMark): boolean {
  if (mark.baseline === undefined) return false;
  return isHorizontal(mark) ? mark.x < mark.baseline : mark.y >= mark.baseline;
}

/**
 * Turn full-band bars into overlays, ordered band by band. Within a band the longest paints first
 * and equal lengths keep the color domain's order, so the later series sits on top.
 */
export function overlayBars(
  marks: RectMark[],
  categoryField: string,
  scales: ResolvedScales,
  authoredOpacity: number | undefined,
): RectMark[] {
  const series = (scales.color?.scale.domain() ?? []).map(String);
  const rank = new Map(series.map((name, index) => [name, index]));
  const rankOf = (mark: RectMark) => rank.get(mark.seriesKey ?? '') ?? series.length;
  const bands = new Map<string, RectMark[]>();
  for (const mark of marks) {
    mark.overlayGroup = String(mark.data[categoryField] ?? '');
    // Counts the chart's series, so a category or a toggled legend with one bar keeps its color.
    if (series.length > 1 && authoredOpacity === undefined) mark.fillOpacity = OVERLAY_FILL_OPACITY;
    const band = bands.get(mark.overlayGroup);
    if (band) band.push(mark);
    else bands.set(mark.overlayGroup, [mark]);
  }
  return [...bands.values()].flatMap((band) =>
    band.sort((a, b) => length(b) - length(a) || rankOf(a) - rankOf(b)),
  );
}

/**
 * Map each overlaid bar to the bars drawn in its band, in paint order. Facet panels repeat
 * category names, so the band's position is part of its identity.
 */
export function overlayBands(marks: readonly { type: string }[]): Map<RectMark, RectMark[]> {
  const bands = new Map<string, RectMark[]>();
  const byMark = new Map<RectMark, RectMark[]>();
  for (const candidate of marks) {
    const mark = candidate as RectMark;
    if (mark.type !== 'rect' || mark.overlayGroup === undefined) continue;
    const key = JSON.stringify([
      mark.overlayGroup,
      isHorizontal(mark) ? mark.y : mark.x,
      mark.baseline,
    ]);
    const band = bands.get(key) ?? [];
    band.push(mark);
    bands.set(key, band);
    byMark.set(mark, band);
  }
  return byMark;
}

/** Where a value label can go on one overlaid bar. */
export interface OverlayLabelSlot {
  /** The bar without the part shorter bars cover. */
  visible: RectMark;
  /** Room between this bar's end and the next longer one's. Undefined for the longest bar. */
  beyond?: number;
  /** The color under the bar: the longer bars over the figure surface. */
  backdrop?: string;
}

/** Find the uncovered end of each overlaid bar, for its value label. */
export function overlayLabelSlots(
  marks: readonly RectMark[],
  surface: string | undefined,
): Map<RectMark, OverlayLabelSlot> {
  const slots = new Map<RectMark, OverlayLabelSlot>();
  for (const [mark, band] of overlayBands(marks)) {
    const negative = runsNegative(mark);
    const side = band.filter((other) => runsNegative(other) === negative);
    const index = side.indexOf(mark);
    const covered = index + 1 < side.length ? length(side[index + 1]) : 0;
    const shown = length(mark) - covered;
    const visible = isHorizontal(mark)
      ? { ...mark, x: negative ? mark.x : mark.x + covered, width: shown }
      : { ...mark, y: negative ? mark.y + covered : mark.y, height: shown };
    slots.set(mark, {
      visible,
      ...(index > 0 ? { beyond: length(side[index - 1]) - length(mark) } : {}),
      backdrop: surface && side.slice(0, index).reduce(paintOver, surface),
    });
  }
  return slots;
}

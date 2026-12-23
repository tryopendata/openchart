/** Move an x axis measured below the plot to the band reserved above it. */
import type { AxisLayout, Rect } from '@opendata-ai/openchart-core';
import type { TopAxisBand } from '../../compile/internal-options';

/** A title's baseline is this much nearer the labels above the plot than below it. */
const FLAT_TITLE_SHIFT = 5;
const ROTATED_TITLE_SHIFT = 6;
/** Label padding the measured height of an x axis already covers. */
const COVERED_LABEL_PADDING = 4;

/** Padding between the axis and its labels that the measured height leaves out. */
export function extraLabelPadding({ labelPadding = COVERED_LABEL_PADDING }: AxisLayout): number {
  return Math.max(0, labelPadding - COVERED_LABEL_PADDING);
}

/** Whether a short figure leaves out this leaf's x axis title. Tooltips and tables keep the name. */
export function omitsXTitle(band?: TopAxisBand): boolean {
  return band?.titles === 'none' || (band?.titles === 'bottom' && band.draws);
}

/**
 * Place the axes of one leaf around a top x axis. The leaf that draws it gets its own x axis
 * mirrored over the plot, and a y title set as a header moves above the band.
 */
export function placeAroundTopAxis(
  axes: { x?: AxisLayout; y?: AxisLayout },
  area: Rect,
  { reserve, lift, draws }: TopAxisBand,
  yHeader: boolean,
  themePadding: number,
): void {
  if (yHeader && axes.y?.titlePosition) axes.y.titlePosition.y -= reserve + lift;
  const { x: axis } = axes;
  if (!draws || !axis) return;
  const y = area.y - lift;
  // The figure draws with its own theme, so padding from this leaf's theme goes on the axis.
  if (themePadding !== COVERED_LABEL_PADDING) axis.labelPadding ??= themePadding;
  const padding = extraLabelPadding(axis);
  if (axis.extent !== undefined) axis.extent += padding;
  if (axis.titlePosition) {
    const rotated = Math.abs(axis.tickAngle ?? 0) > 10;
    const below = axis.titlePosition.y - axis.start.y;
    axis.titlePosition.y = y - padding - below + (rotated ? ROTATED_TITLE_SHIFT : FLAT_TITLE_SHIFT);
  }
  axis.orient = 'top';
  axis.gridlines = [];
  // The bars stand on the bottom axis, so a line up here is drawn only on request.
  axis.domainLine = axis.domainLine === true;
  axis.start = { x: axis.start.x, y };
  axis.end = { x: axis.end.x, y };
}

/** Measure reference reserves and place rule and band labels in the admitted rows. */
import type {
  Annotation,
  Rect,
  RefLineAnnotation,
  ResolvedAnnotation,
  ThemeColors,
} from '@opendata-ai/openchart-core';
import { DEFAULT_LINE_HEIGHT } from './constants';
import {
  type AnnotationMeasureTextFn,
  computeTextBlockBounds,
  estimateLabelBounds,
} from './geometry';
import type { PlacementObstacle } from './placement';
import {
  admitReferenceRows,
  laneCandidate,
  laneLabelSpan,
  packReferenceRows,
  type ReferenceLaneLabel,
  type ReferenceReserve,
  referenceLaneHeights,
} from './reference-lane';
import {
  containsLabel,
  placeLineEnd,
  placeRightLabel,
  type ReferenceLanes,
  warnOverflow,
} from './reference-placement';
import { wrapAnnotationText } from './wrap-text';

export {
  admitReferenceRows,
  laneCandidate,
  laneLabelSpan,
  packReferenceRows,
  REFERENCE_LANE_GAP,
  REFERENCE_LANE_PAD,
  type ReferenceLaneLabel,
  type ReferenceLaneRow,
  type ReferenceLaneSlot,
  type ReferenceReserve,
  referenceLaneHeights,
} from './reference-lane';
export type { ReferenceLanes } from './reference-placement';

/** Default gap from a facet gutter to its panel edge, in pixels. */
export const REFERENCE_PANEL_INSET = 16;

/** Empty reserve for figures without a lane. */
export const NO_REFERENCE_RESERVE: ReferenceReserve = {
  right: 0,
  top: 0,
  labelWidth: 0,
  labels: [],
  rows: [],
};

/** Annotation visibility at the figure's resolved breakpoint. */
export interface ReferenceVisibility {
  tooltipOnly?: boolean;
  autoThin?: boolean;
  hiddenNotes?: ReadonlySet<number>;
}

function visible(a: Annotation, index: number, visibility: ReferenceVisibility): boolean {
  if (visibility.hiddenNotes?.has(index)) return false;
  if (!visibility.tooltipOnly || a.responsive === false) return true;
  return !!visibility.autoThin && a.responsive !== 'hide';
}

/** Measure unwrapped top labels and the wrapped right gutter before scales are final. */
export function referenceLabelReserve(
  annotations: Annotation[],
  width: number,
  measure: AnnotationMeasureTextFn,
  fontSize: number,
  edgeInset = REFERENCE_PANEL_INSET,
  visibility: ReferenceVisibility = {},
): ReferenceReserve {
  const labelWidth = Math.max(24, Math.min(160, width * 0.25));
  const labels: ReferenceLaneLabel[] = [];
  let rightWidth = 0;
  for (const [index, a] of annotations.entries()) {
    const kind = laneCandidate(a);
    if (!kind || a.type === 'text' || !a.label || !visible(a, index, visibility)) continue;
    const font = {
      fontSize: a.fontSize ?? fontSize,
      fontWeight: a.fontWeight ?? (kind === 'band' ? 500 : 400),
      lineHeight: DEFAULT_LINE_HEIGHT,
    };
    if (a.type === 'refline' && a.y !== undefined) {
      const lines = wrapAnnotationText(a.label, labelWidth, font, measure);
      const size = computeTextBlockBounds(0, 0, lines.join('\n'), font, measure);
      rightWidth = Math.max(rightWidth, Math.min(labelWidth, Math.ceil(size.width)));
      continue;
    }
    const size = computeTextBlockBounds(0, 0, a.label, font, measure);
    labels.push({ index, kind, width: size.width, height: size.height });
  }
  // Right labels start 24px into the gutter, measured from an 8px inset.
  const right = rightWidth > 0 ? rightWidth + 24 - 8 + edgeInset : 0;
  const reserve = { right, top: 0, labelWidth, labels, rows: [] };
  const rows = packReferenceRows(labels);
  return admitReferenceRows(reserve, rows, referenceLaneHeights(rows).at(-1) ?? 0);
}

/** The SVG inset by 8px, below the top chrome when present. */
export function defaultReferenceContainer(
  svg: { width: number; height: number },
  topBound?: number,
): Rect {
  return {
    x: 8,
    y: topBound ?? 8,
    width: svg.width - 16,
    height: svg.height - (topBound ?? 8) - 8,
  };
}

function placeTopLabel(
  resolved: ResolvedAnnotation,
  area: Rect,
  container: Rect,
  reserve: ReferenceReserve,
  measure: AnnotationMeasureTextFn,
): boolean {
  const { specIndex, label, line, rect } = resolved;
  if (specIndex === undefined || !label || (!line && !rect)) return false;
  const row =
    reserve.topLane === false
      ? undefined
      : reserve.rows.find((slot) => slot.members.includes(specIndex));
  const size = estimateLabelBounds(label, measure);
  const top = row && area.y - row.above;
  const admitted = top !== undefined && top >= container.y && top + size.height <= area.y;
  if (!admitted && !line) return false;
  const { left, side } = laneLabelSpan(
    { kind: line ? 'rule' : 'band', width: size.width },
    line?.start.x ?? rect!.x,
    area,
    container,
    row?.sides?.[specIndex],
  );
  label.style.textAnchor = side;
  label.x = side === 'start' ? left : left + size.width;
  label.y = admitted ? top + label.style.fontSize : area.y + 16;
  if (line && admitted) line.start.y = top;
  resolved.bounds = label.bounds = estimateLabelBounds(label, measure);
  return admitted;
}

/** Place an admitted band in its packed row. Otherwise keep the inside label. */
export function placeBandLabel(
  range: ResolvedAnnotation,
  area: Rect,
  container: Rect,
  reserve: ReferenceReserve,
  measure: AnnotationMeasureTextFn,
  _warn?: (message: string) => void,
): void {
  placeTopLabel(range, area, container, reserve, measure);
}

/** Place unpinned labels while preserving the resolver's authored ends and offsets. */
export function placeReferenceLabel(
  annotation: RefLineAnnotation,
  resolved: ResolvedAnnotation,
  area: Rect,
  container: Rect,
  reserve: ReferenceReserve,
  lanes: ReferenceLanes,
  measure: AnnotationMeasureTextFn,
  colors?: ThemeColors,
  warn?: (message: string) => void,
  obstacles: PlacementObstacle[] = [],
): void {
  const { label, line } = resolved;
  const placement = annotation.labelPlacement;
  if (!label || !line || !placement) return;
  if (annotation.labelOffset !== undefined) {
    if (!containsLabel(container, estimateLabelBounds(label, measure)))
      warn?.(
        '[openchart] Reference labelOffset pins an overflowing label; remove labelOffset to allow automatic containment.',
      );
  } else if (placement === 'outside' || placement === 'auto') {
    if (annotation.y === undefined) {
      const admitted = placeTopLabel(resolved, area, container, reserve, measure);
      if (!admitted && placement === 'outside') warnOverflow(lanes, warn);
      return;
    }
    if (placement === 'outside' && reserve.right > 0) {
      label.background = colors?.annotationPlate;
      placeRightLabel(resolved, area, container, reserve, lanes, measure, warn);
      return;
    }
    if (placement === 'outside') warnOverflow(lanes, warn);
    placeLineEnd(
      label,
      line,
      container,
      measure,
      obstacles,
      placement === 'auto' ? warn : undefined,
    );
  }
  resolved.bounds = label.bounds = estimateLabelBounds(label, measure);
}

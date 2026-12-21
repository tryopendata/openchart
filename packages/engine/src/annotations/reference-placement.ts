/** Position horizontal rule labels at a clear end or in the reserved right gutter. */
import type { Rect, ResolvedAnnotation, ResolvedLabel } from '@opendata-ai/openchart-core';
import { overlapArea } from '@opendata-ai/openchart-core';
import { LANE_LABEL_GAP } from './constants';
import { type AnnotationMeasureTextFn, estimateLabelBounds, refreshConnector } from './geometry';
import type { PlacementObstacle } from './placement';
import { REFERENCE_LANE_GAP, type ReferenceReserve } from './reference-lane';
import { wrapAnnotationText } from './wrap-text';

/** Stacking and overflow state shared by reference labels during a compile. */
export interface ReferenceLanes {
  rightLabels?: ResolvedAnnotation[];
  topOverflow?: boolean;
}

/** Report a failed authored outside placement once for the whole stack. */
export function warnOverflow(lanes: ReferenceLanes, warn?: (message: string) => void): void {
  if (lanes.topOverflow) return;
  warn?.(
    '[openchart] Outside reference labels exceed their available lane; use shorter labels or a taller figure.',
  );
  lanes.topOverflow = true;
}

/** Whether a label stays inside its figure or panel. */
export function containsLabel(region: Rect, box: Rect): boolean {
  return (
    box.x >= region.x &&
    box.y >= region.y &&
    box.x + box.width <= region.x + region.width &&
    box.y + box.height <= region.y + region.height
  );
}

/** Try both ends above, then both below. Keep the preferred end if all four collide. */
export function placeLineEnd(
  label: ResolvedLabel,
  line: NonNullable<ResolvedAnnotation['line']>,
  container: Rect,
  measure: AnnotationMeasureTextFn,
  obstacles: PlacementObstacle[],
  warn?: (message: string) => void,
): void {
  const above = line.start.y - LANE_LABEL_GAP;
  const below = line.start.y + LANE_LABEL_GAP + 0.8 * label.style.fontSize;
  for (const y of [above, below]) {
    for (const anchor of ['end', 'start'] as const) {
      label.x = line[anchor].x;
      label.y = y;
      label.style.textAnchor = anchor;
      const box = estimateLabelBounds(label, measure);
      if (
        containsLabel(container, box) &&
        obstacles.every((o) => o.kind === 'area-fill' || overlapArea(box, o) === 0)
      )
        return;
    }
  }
  label.x = line.end.x;
  label.y = above;
  label.style.textAnchor = 'end';
  warn?.('[openchart] Reference label has no clear contained position; use shorter text.');
}

function sweepGutter(
  stack: ResolvedAnnotation[],
  bottom: number,
  measure: AnnotationMeasureTextFn,
): number {
  let nextTop = bottom + REFERENCE_LANE_GAP;
  for (const item of [...stack].reverse()) {
    const label = item.label!;
    const box = estimateLabelBounds(label, measure);
    label.y += Math.min(0, nextTop - REFERENCE_LANE_GAP - box.y - box.height);
    item.bounds = label.bounds = estimateLabelBounds(label, measure);
    nextTop = item.bounds.y;
    if (label.connector) label.connector = refreshConnector(label.connector, item.bounds, 0);
  }
  return nextTop;
}

/** Wrap and stack an authored outside label, tying its left edge to its own rule. */
export function placeRightLabel(
  resolved: ResolvedAnnotation,
  area: Rect,
  container: Rect,
  reserve: ReferenceReserve,
  lanes: ReferenceLanes,
  measure: AnnotationMeasureTextFn,
  warn?: (message: string) => void,
): void {
  const label = resolved.label!;
  const target = resolved.line!.end;
  label.lines = wrapAnnotationText(label.text, reserve.labelWidth, label.style, measure);
  label.style.textAnchor = 'start';
  label.x = container.x + container.width - reserve.right + 24;
  const stack = (lanes.rightLabels ??= []);
  const previous = stack.at(-1)?.bounds;
  const box = estimateLabelBounds(label, measure);
  const top = Math.max(
    area.y,
    target.y - box.height / 2,
    previous ? previous.y + previous.height + REFERENCE_LANE_GAP : area.y,
  );
  label.y += top - box.y;
  stack.push(resolved);
  const bottom = Math.min(container.y + container.height, area.y + area.height);
  if (sweepGutter(stack, bottom, measure) < area.y) warnOverflow(lanes, warn);
  label.connector = refreshConnector(
    {
      from: { ...target },
      to: { ...target },
      endpoint: { ...target },
      stroke: resolved.stroke ?? '#666666',
      style: 'straight',
      arrow: false,
      labelAttachment: 'left-center',
    },
    label.bounds!,
    0,
  );
}

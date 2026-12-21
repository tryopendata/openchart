/** Pack measured event and band labels into the rows available above the plot. */
import type { Annotation, Rect } from '@opendata-ai/openchart-core';
import { LANE_LABEL_GAP } from './constants';

/** Space between neighboring labels and between rows, in pixels. */
export const REFERENCE_LANE_GAP = 8;
/** Additional clearance from the plot below the last row. */
export const REFERENCE_LANE_PAD = 8;

type Side = 'start' | 'end';
type Container = Pick<Rect, 'x' | 'width'>;

/** Measured label keyed by its original spec index. */
export interface ReferenceLaneLabel {
  kind: 'rule' | 'band';
  index: number;
  width: number;
  height: number;
}

/** Pixel location of a rule or the two resolved edges of a band. */
export interface ReferencePosition {
  x: number;
  x2?: number;
}

/** A row of labels with non-overlapping spans. */
export interface ReferenceLaneRow {
  members: number[];
  height: number;
  sides?: Record<number, Side>;
}

/** Admitted row with its distance above the plot and the chosen rule sides. */
export interface ReferenceLaneSlot {
  members: number[];
  above: number;
  sides?: Record<number, Side>;
}

/** Measured gutter and top lane, including only the rows the budget admitted. */
export interface ReferenceReserve {
  right: number;
  top: number;
  labelWidth: number;
  labels: ReferenceLaneLabel[];
  rows: ReferenceLaneSlot[];
  topLane?: boolean;
}

/** Identify unpinned labels eligible for a top row or an authored right gutter. */
export function laneCandidate(a: Annotation): ReferenceLaneLabel['kind'] | null {
  if (a.type === 'text' || !a.label || a.labelOffset !== undefined) return null;
  if (a.type === 'range')
    return a.x1 !== undefined && a.x2 !== undefined && a.labelAnchor === undefined ? 'band' : null;
  if (a.y !== undefined) return a.labelPlacement === 'outside' ? 'rule' : null;
  return a.x !== undefined && (a.labelPlacement === 'auto' || a.labelPlacement === 'outside')
    ? 'rule'
    : null;
}

/** Compute the same horizontal extent for packing and drawing a label. */
export function laneLabelSpan(
  label: Pick<ReferenceLaneLabel, 'kind' | 'width'>,
  x: number,
  _plot: Pick<Rect, 'x'>,
  container: Container,
  chosen?: Side,
): { left: number; side: Side } {
  const limit = container.x + container.width - label.width;
  if (label.kind === 'band')
    return { left: Math.max(container.x, Math.min(limit, x)), side: 'start' };
  const side = chosen ?? (x + LANE_LABEL_GAP > limit ? 'end' : 'start');
  const left = side === 'start' ? x + LANE_LABEL_GAP : x - LANE_LABEL_GAP - label.width;
  // On a very narrow figure neither side may fit. Keep the ink in the figure.
  return { left: Math.max(container.x, Math.min(limit, left)), side };
}

interface Span {
  label: ReferenceLaneLabel;
  side: Side;
  left: number;
  right: number;
  alternate?: Span;
}

function spansFor(
  label: ReferenceLaneLabel,
  x: number,
  plot: Pick<Rect, 'x'>,
  container: Container,
): Span {
  const span = (side?: Side): Span => {
    const position = laneLabelSpan(label, x, plot, container, side);
    return { ...position, label, right: position.left + label.width };
  };
  const preferred = span();
  if (label.kind === 'rule') {
    const space = preferred.side === 'start' ? x - container.x : container.x + container.width - x;
    if (space >= label.width + LANE_LABEL_GAP)
      preferred.alternate = span(preferred.side === 'start' ? 'end' : 'start');
  }
  return preferred;
}

function clear(a: Span, b: Span): boolean {
  return a.left >= b.right + REFERENCE_LANE_GAP || b.left >= a.right + REFERENCE_LANE_GAP;
}

function addToRow(row: Span[], incoming: Span): boolean {
  for (const span of [incoming, incoming.alternate]) {
    if (!span) continue;
    if (row.every((member) => clear(member, span))) {
      row.push(span);
      return true;
    }
  }
  // Two close rules in increasing x order need the earlier label on the left.
  const conflicts = row.filter((member) => !clear(member, incoming));
  if (conflicts.length !== 1) return false;
  const [previous] = conflicts;
  const other = previous.alternate;
  if (!other || !clear(other, incoming)) return false;
  if (!row.every((member) => member === previous || clear(other, member))) return false;
  row[row.indexOf(previous)] = other;
  row.push(incoming);
  return true;
}

/** Pack in source order. Without a scale each rule gets a row and bands stay inside. */
export function packReferenceRows(
  labels: ReferenceLaneLabel[],
  xOf?: (index: number) => ReferencePosition | null,
  plot?: Pick<Rect, 'x'>,
  container?: Container,
): ReferenceLaneRow[] {
  if (!xOf || !plot || !container)
    return labels
      .filter((l) => l.kind === 'rule')
      .map((l) => ({ members: [l.index], height: l.height }));
  const rows: Span[][] = [];
  for (const label of labels) {
    const location = xOf(label.index);
    if (!location) continue;
    let { x } = location;
    if (label.kind === 'band') {
      const { x2 } = location;
      if (x2 === undefined || Math.abs(x2 - x) >= label.width + 2 * LANE_LABEL_GAP) continue;
      x = Math.min(x, x2);
    }
    const span = spansFor(label, x, plot, container);
    if (!rows.some((row) => addToRow(row, span))) rows.push([span]);
  }
  return rows.map((row) => ({
    members: row.map((s) => s.label.index),
    height: Math.max(...row.map((s) => s.label.height)),
    sides: Object.fromEntries(row.map((s) => [s.label.index, s.side])),
  }));
}

/** Cumulative lane height through each row, including the pad to the plot. */
export function referenceLaneHeights(rows: ReferenceLaneRow[]): number[] {
  let sum = 0;
  return rows.map((row) => (sum = sum + row.height + REFERENCE_LANE_GAP) + REFERENCE_LANE_PAD);
}

/** Admit whole rows and position the admitted stack flush against the plot. */
export function admitReferenceRows(
  reserve: ReferenceReserve,
  rows: ReferenceLaneRow[],
  laneReserve: number,
): ReferenceReserve & { topLane: boolean } {
  const cumulative = referenceLaneHeights(rows);
  let admitted = 0;
  while (admitted < rows.length && cumulative[admitted] <= laneReserve) admitted++;
  const total = admitted ? cumulative[admitted - 1] : 0;
  let offset = 0;
  const slots = rows.slice(0, admitted).map(({ members, sides, height }) => {
    const slot = { members, sides, above: total - offset };
    offset += height + REFERENCE_LANE_GAP;
    return slot;
  });
  return { ...reserve, top: laneReserve, rows: slots, topLane: admitted > 0 };
}

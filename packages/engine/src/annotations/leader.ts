/** Callout attachment and automatic leader routing in plot pixels. */
import type { Point, Rect, ResolvedAnnotation, ResolvedLabel } from '@opendata-ai/openchart-core';
import { DEFAULT_LINE_HEIGHT, LEADER_STANDOFF, LEADER_XHEIGHT_RATIO } from './constants';

type Connector = NonNullable<ResolvedLabel['connector']>;
type Attachment = NonNullable<Connector['textAttach']>;
const STRAIGHT_ANGLE = 10;

/** Store line midlines relative to the block so motion needs no text measurement. */
export function stampTextAttach(
  resolved: ResolvedAnnotation,
  connector: Connector,
  autoStyle: boolean = connector.autoStyle ?? false,
): Connector {
  const { label, bounds, subtitle } = resolved;
  if (!label || !bounds || resolved.type !== 'text' || connector.style === 'drop-line')
    return connector;
  const tail = subtitle ?? label;
  const lines = tail.lines?.length ?? tail.text.split('\n').length;
  const size = tail.style.fontSize;
  const lastBaseline = tail.y + (lines - 1) * size * (tail.style.lineHeight ?? DEFAULT_LINE_HEIGHT);
  return {
    ...connector,
    textAttach: {
      first: label.y - bounds.y - LEADER_XHEIGHT_RATIO * label.style.fontSize,
      last: lastBaseline - bounds.y - LEADER_XHEIGHT_RATIO * size,
      edge: label.style.textAnchor ?? 'start',
    },
    ...(autoStyle ? { autoStyle: true } : {}),
  };
}

/** Use the opposite edge when a vertical callout only fits to the left. */
export function mirrorCallout(x: number, width: number, plot: Rect): boolean {
  return x + width > plot.x + plot.width && x - width >= plot.x;
}

/** Leave a callout at its aligned edge or a line midline, unless the gap would reach the target. */
export const leaderExit = (bounds: Rect, attach: Attachment, target: Point) => {
  const { x, y, width, height } = bounds;
  const right = x + width;
  const bottom = y + height;
  // Subtracting and adding the width of an end-aligned label can lose the last decimal.
  const tolerance = Number.EPSILON * Math.max(1, Math.abs(x), Math.abs(right));
  if (target.x >= x - tolerance && target.x <= right + tolerance) {
    if (target.y >= y - LEADER_STANDOFF && target.y <= bottom + LEADER_STANDOFF) return null;
    return {
      x: attach.edge === 'end' ? right : attach.edge === 'middle' ? x + width / 2 : x,
      y: target.y < y ? y - LEADER_STANDOFF : bottom + LEADER_STANDOFF,
      exit: 'vertical' as const,
    };
  }

  const left = target.x < x;
  const gap = left ? x - target.x : target.x - right;
  if (gap <= LEADER_STANDOFF) return null;
  return {
    x: left ? x - LEADER_STANDOFF : right + LEADER_STANDOFF,
    y: y + (target.y <= y + height / 2 ? attach.first : attach.last),
    exit: 'horizontal' as const,
  };
};

/** Keep a straight chord within ten degrees of either axis. */
export function leaderStyle(from: Point, endpoint: Point): 'straight' | 'curve' {
  const dx = Math.abs(endpoint.x - from.x);
  const dy = Math.abs(endpoint.y - from.y);
  return Math.min(dx, dy) <= Math.max(dx, dy) * Math.tan((STRAIGHT_ANGLE * Math.PI) / 180)
    ? 'straight'
    : 'curve';
}

/** A single quadratic leaves the block along the exit axis and arrives on the other axis. */
export function leaderControl(
  from: Point,
  endpoint: Point,
  exit: 'horizontal' | 'vertical',
): Point {
  return exit === 'horizontal' ? { x: endpoint.x, y: from.y } : { x: from.x, y: endpoint.y };
}

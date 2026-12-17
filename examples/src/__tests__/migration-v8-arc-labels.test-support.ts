import type { ArcMark, ChartLayout } from '@opendata-ai/openchart-core';
import { detectCollision, estimateTextWidth } from '@opendata-ai/openchart-core';

const LEADER = 12;

/** Where the straight leader from `from` to the slice's centroid first meets the rim. */
function rimCrossing(mark: ArcMark, from: { x: number; y: number }) {
  const { center, centroid, outerRadius } = mark;
  const dx = centroid.x - from.x;
  const dy = centroid.y - from.y;
  const fx = from.x - center.x;
  const fy = from.y - center.y;
  const a = dx * dx + dy * dy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - outerRadius ** 2;
  const t = (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  return { x: from.x + t * dx, y: from.y + t * dy };
}

/**
 * Checks every visible pie or donut label in a compiled layout and returns the
 * broken rules. Each line sits on its slice's side of the center and keeps its
 * bottom corner, where the leader ends, on or beyond the leader circle. The
 * drawn line lies inside the plot and clear of the other lines. Its leader
 * runs from its anchor to its own centroid and meets the rim on that side.
 */
export function arcLabelBreaks(layout: ChartLayout) {
  const arcs = layout.marks.filter(
    (mark): mark is ArcMark => mark.type === 'arc' && !!mark.label?.visible,
  );
  const { area } = layout;
  const boxes: { x: number; y: number; width: number; height: number }[] = [];
  const broken: string[] = [];
  for (const mark of arcs) {
    const label = mark.label!;
    const side = Math.sin((mark.startAngle + mark.endAngle) / 2) > 0 ? 1 : -1;
    const half = label.style.fontSize * 0.6;
    const width = estimateTextWidth(label.text, label.style.fontSize, label.style.fontWeight);
    const box = {
      x: side < 0 ? label.x - width : label.x,
      y: label.y - half,
      width,
      height: 2 * half,
    };
    const fail = (rule: string) => broken.push(`${label.text}: ${rule}`);
    if (
      label.style.textAnchor !== (side < 0 ? 'end' : 'start') ||
      side * (label.x - mark.center.x) < 0
    )
      fail('crosses the center');
    const reach = Math.hypot(label.x - mark.center.x, label.y + half - mark.center.y);
    if (reach < mark.outerRadius + LEADER - 1e-6)
      fail(`leader end ${reach.toFixed(2)} from center`);
    if (
      box.x < area.x - 1e-6 ||
      box.x + width > area.x + area.width + 1e-6 ||
      box.y < area.y - 1e-6 ||
      box.y + box.height > area.y + area.height + 1e-6
    )
      fail('leaves the plot');
    if (boxes.some((other) => detectCollision(box, other))) fail('overlaps another line');
    boxes.push(box);
    const leader = label.connector;
    if (
      leader?.from.x !== label.x ||
      leader.from.y !== label.y ||
      leader.to.x !== mark.centroid.x ||
      leader.to.y !== mark.centroid.y
    )
      fail('leader is not from its anchor to its own centroid');
    else if (side * (rimCrossing(mark, leader.from).x - mark.center.x) <= 0)
      fail('leader meets the rim across the center');
  }
  return { lines: arcs.length, broken };
}

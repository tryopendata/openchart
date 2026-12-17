import type { ArcMark, ChartLayout } from '@opendata-ai/openchart-core';
import { detectCollision, estimateTextWidth } from '@opendata-ai/openchart-core';

const LEADER = 12;

/** Find the first inward crossing by walking the leader in drawing order. */
function entersSlice(mark: ArcMark) {
  const { from, to, control, style } = mark.label!.connector!;
  const middle = style === 'curve' ? control : undefined;
  for (let i = 0; i <= 10000; i++) {
    const t = i / 10000;
    const at = (k: 'x' | 'y') =>
      (1 - t) ** 2 * from[k] +
      2 * t * (1 - t) * (middle?.[k] ?? (from[k] + to[k]) / 2) +
      t ** 2 * to[k] -
      mark.center[k];
    const x = at('x');
    const y = at('y');
    if (Math.hypot(x, y) > mark.outerRadius) continue;
    const angle = Math.atan2(x, -y);
    const turn = Math.PI * 2;
    const along = (angle - mark.startAngle + turn) % turn;
    return along <= mark.endAngle - mark.startAngle;
  }
  return false;
}

/**
 * Checks every visible pie or donut label in a compiled layout and returns the
 * broken rules. Each line sits on its slice's side of the center and keeps its
 * bottom corner, where the leader ends, on or beyond the leader circle. The
 * drawn line lies inside the plot and clear of the other lines. Its leader
 * runs from its anchor to its own centroid and enters through that slice.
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
    else if (!entersSlice(mark)) fail('leader enters another slice');
  }
  return { lines: arcs.length, broken };
}

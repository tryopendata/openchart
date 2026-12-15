/** Intersect SVG geometry with a data window for empty-view checks and label placement. */
import type { Mark, Point, Rect } from '@opendata-ai/openchart-core';
import { flattenLinePath } from '../geo/line-geometry';
import type { SequenceDomains } from './types';

type Pair = [number, number];

/** Clip the segment parameter interval against both axes at once. */
export function clippedInterval(from: Pair, to: Pair, domains: SequenceDomains): Pair | undefined {
  let enter = 0;
  let leave = 1;
  for (const axis of [0, 1] as const) {
    const [lo, hi] = axis === 0 ? domains.x : domains.y;
    const delta = to[axis] - from[axis];
    if (delta === 0) {
      if (from[axis] < lo || from[axis] > hi) return;
      continue;
    }
    const a = (lo - from[axis]) / delta;
    const b = (hi - from[axis]) / delta;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return;
  }
  return [enter, leave];
}

/** Preserve each visible run separately, including crossings with no visible observations. */
export function placementMarks(marks: Mark[], area: Rect): Mark[] {
  const bounds: SequenceDomains = {
    x: [area.x, area.x + area.width],
    y: [area.y, area.y + area.height],
  };
  const output: Mark[] = [];
  for (const mark of marks) {
    if (mark.type !== 'line') {
      output.push(mark);
      continue;
    }
    for (const path of flattenLinePath(mark.path)) {
      let run: Point[] = [];
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i];
        const interval = clippedInterval([a.x, a.y], [b.x, b.y], bounds);
        if (!interval) {
          run = [];
          continue;
        }
        const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        if (!run.length || interval[0] > 0) {
          run = [at(interval[0])];
          output.push({ ...mark, points: run });
        }
        run.push(at(interval[1]));
        if (interval[1] < 1) run = [];
      }
    }
  }
  return output;
}

/** Check the geometry consumed by one SVG projection, before a player can start. */
import type { LineMark, SequenceResult } from '@opendata-ai/openchart-core';
import { failure, success } from './diagnostics';
import type { SequenceTarget } from './types';

function geometry(target: SequenceTarget) {
  const { plotClip, layout } = target;
  if (
    layout.markRenderMode === 'canvas' ||
    !layout.xInvert ||
    !layout.yInvert ||
    !Object.values(plotClip).every(Number.isFinite) ||
    plotClip.width <= 0 ||
    plotClip.height <= 0
  )
    return;
  const keys = new Set<string>();
  const lines = new Map<string, LineMark>();
  const points = new Map<string, unknown>();
  for (const mark of target.drawMarks) {
    if ((mark.type !== 'line' && mark.type !== 'point') || !mark.key) return;
    const key = `${mark.type}/${mark.key}`;
    if (keys.has(key)) return;
    keys.add(key);
    if (mark.type === 'point') {
      points.set(key, mark.data);
      if (!Number.isFinite(mark.cx) || !Number.isFinite(mark.cy)) return;
    } else {
      if (
        !mark.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) ||
        !mark.path ||
        /NaN|Infinity/.test(mark.path)
      )
        return;
      lines.set(key, mark);
    }
  }
  return { lines, points };
}

/** Fading whole series is fine. Changing the observations in a retained line is not. */
export function preflight(from: SequenceTarget, to: SequenceTarget): SequenceResult<void> {
  const a = geometry(from);
  const b = geometry(to);
  if (!a || !b)
    return failure(
      'unsupported-transition',
      'spec',
      'A view lacks finite SVG geometry with unique mark keys.',
      'Check the panel size, observations and key field.',
    );
  // All views draw the same transformed rows. A duplicated explicit key can be
  // renumbered by filtering, assigning the same SVG point to a different row.
  for (const [key, datum] of b.points) {
    if (a.points.has(key) && a.points.get(key) !== datum)
      return failure(
        'unsupported-transition',
        'spec',
        'A point key switches observations between views.',
        'Use distinct observation keys across all series or omit encoding.key.',
      );
  }
  for (const [key, next] of b.lines) {
    const prev = a.lines.get(key);
    if (!prev) continue;
    if (
      prev.points.length !== next.points.length ||
      prev.pointKeys?.some((k, i) => k !== next.pointKeys?.[i])
    )
      return failure(
        'unsupported-transition',
        'spec',
        'A retained line changed its observation keys.',
        'Keep whole series or use a zero-duration cut.',
      );
  }
  return success(undefined);
}

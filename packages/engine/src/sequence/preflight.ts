/** Check the geometry consumed by one SVG projection, before a player can start. */
import type { LineMark, ScaleInvert, SequenceResult } from '@opendata-ai/openchart-core';
import { failure, success } from './diagnostics';
import type { SequenceTarget } from './types';

// The SVG painter projects disappearing marks into the next scale and
// incoming marks into the previous one. Its path writer rounds to 0.001 px.
function canProject(pixel: number, from: ScaleInvert, to: ScaleInvert): boolean {
  const unit = (pixel - from.topPixel) / (from.bottomPixel - from.topPixel);
  const value = from.topData + (from.bottomData - from.topData) * unit;
  const fraction = (value - to.topData) / (to.bottomData - to.topData);
  const projected = to.topPixel + (to.bottomPixel - to.topPixel) * fraction;
  return Number.isFinite(projected * 1000);
}

function geometry(target: SequenceTarget, other: SequenceTarget) {
  const { plotClip, layout } = target;
  if (
    layout.markRenderMode === 'canvas' ||
    !layout.xInvert ||
    !layout.yInvert ||
    !other.layout.xInvert ||
    !other.layout.yInvert ||
    !Object.values(plotClip).every(Number.isFinite) ||
    plotClip.width <= 0 ||
    plotClip.height <= 0
  )
    return;
  // Affine projection reaches its extremes at the edges. Include both
  // the axes and any segment endpoints beyond the visible window.
  let left = plotClip.x;
  let right = left + plotClip.width;
  let top = plotClip.y;
  let bottom = top + plotClip.height;
  function include(x: number, y: number) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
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
      include(mark.cx, mark.cy);
    } else {
      if (!mark.path || /NaN|Infinity/.test(mark.path)) return;
      for (const point of mark.points) include(point.x, point.y);
      lines.set(key, mark);
    }
  }
  if (
    !canProject(left, layout.xInvert, other.layout.xInvert) ||
    !canProject(right, layout.xInvert, other.layout.xInvert) ||
    !canProject(top, layout.yInvert, other.layout.yInvert) ||
    !canProject(bottom, layout.yInvert, other.layout.yInvert)
  )
    return;
  return { lines, points };
}

/** Fading whole series is fine. Changing the observations in a retained line is not. */
export function preflight(from: SequenceTarget, to: SequenceTarget): SequenceResult<void> {
  const a = geometry(from, to);
  const b = geometry(to, from);
  if (!a || !b)
    return failure(
      'unsupported-transition',
      'spec',
      'A view lacks finite SVG geometry or unique mark keys on the transition scales.',
      'Check the scale limits, observations and key field, or use a zero-duration cut.',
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

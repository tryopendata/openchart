/** Decides which reference lines have no place on a chart's scales. */
import type { Annotation } from '@opendata-ai/openchart-core';
import { referenceValue } from '../layout/reference-extent';
import type { ResolvedScale, ResolvedScales } from '../layout/scales';
import { resolvePosition } from './position';

const EDGE_TOLERANCE = 0.5;

function hasPosition(value: string | number, resolved: ResolvedScale): boolean {
  const { scale, type } = resolved;
  if (!('clamp' in scale)) return resolvePosition(value, resolved) !== null;
  const anchor = referenceValue(value, type);
  if (anchor === undefined) return false;
  // A clamped scale would pin an outside value to the nearest edge.
  const position = scale.copy().clamp(false)(+anchor);
  const [start, end] = scale.range();
  return (
    Number.isFinite(position) &&
    position >= Math.min(start, end) - EDGE_TOLERANCE &&
    position <= Math.max(start, end) + EDGE_TOLERANCE
  );
}

/** Spec indices of reference lines without a finite position inside their axis's domain. */
export function undrawnReferences(
  annotations: readonly Annotation[],
  scales: ResolvedScales,
): ReadonlySet<number> {
  const undrawn = new Set<number>();
  for (const [index, note] of annotations.entries()) {
    if (note.type !== 'refline') continue;
    const axis = note.y !== undefined ? 'y' : 'x';
    const scale = scales[axis];
    const value = note[axis];
    if (!scale || value === undefined || !hasPosition(value, scale)) undrawn.add(index);
  }
  return undrawn;
}

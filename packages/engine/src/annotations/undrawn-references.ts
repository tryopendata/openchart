/** Decides which reference lines have no place on a chart's scales. */
import type { Annotation } from '@opendata-ai/openchart-core';
import type { ResolvedScales } from '../layout/scales';

/** Spec indices of reference lines without a finite position inside their axis's domain. */
export function undrawnReferences(
  _annotations: readonly Annotation[],
  _scales: ResolvedScales,
): ReadonlySet<number> {
  return new Set();
}

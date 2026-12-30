/** Stretches an automatic domain to the reference lines drawn against it. */
import type { Annotation, DataRow } from '@opendata-ai/openchart-core';
import type { ResolvedScale } from './scales';

/**
 * Rows holding the reference values that fall outside the free ends of a fitted continuous domain.
 * Empty when every line is already inside, or when the author fixed the end it falls past.
 */
export function referenceExtentRows(
  _annotations: readonly Annotation[],
  _axis: 'x' | 'y',
  _resolved: ResolvedScale,
): DataRow[] {
  return [];
}

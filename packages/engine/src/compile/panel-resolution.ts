/** Which position scales a faceted figure's panels share. */
import type { ResolveConfig, ResolveMode } from '@opendata-ai/openchart-core';
import type { FacetDirection } from './render-spec';

/**
 * Resolve x and y sharing between panels. A row facet compares x and separates y, a column
 * facet compares y and separates x, and a wrapped grid shares both. An authored mode wins.
 */
export function panelResolution(
  resolve: ResolveConfig | undefined,
  direction: FacetDirection,
): Record<'x' | 'y', ResolveMode> {
  return {
    x: resolve?.scale?.x ?? (direction === 'column' ? 'independent' : 'shared'),
    y: resolve?.scale?.y ?? (direction === 'row' ? 'independent' : 'shared'),
  };
}

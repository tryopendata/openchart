/** The identity, order and header text of facet panels, for single and layered charts. */
import type { FacetChannel } from '@opendata-ai/openchart-core';
import { applyCategoricalSort } from '../layout/scales';

/** The key `groupByField` gives rows whose facet value is null or absent. */
const MISSING_PANEL = '__default__';

/** The key of the panel that draws a row with this facet value. */
export function facetPanelKey(value: unknown): string {
  return String(value ?? MISSING_PANEL);
}

/** The header a reader sees. Rows without a facet value read "No data", as on a map key. */
export function facetPanelLabel(key: string): string {
  return key === MISSING_PANEL ? 'No data' : key;
}

/**
 * Sort panels the way a categorical axis sorts, so 9 comes before 10. The panel of rows without
 * a facet value goes last in both directions. `sort: null` keeps the order of the data.
 */
export function orderFacetPanels(keys: string[], sort: FacetChannel['sort'] = 'ascending') {
  if (sort === null) return keys;
  const missing = keys.filter((key) => key === MISSING_PANEL);
  const named = keys.filter((key) => key !== MISSING_PANEL);
  return [...applyCategoricalSort(named, sort), ...missing];
}

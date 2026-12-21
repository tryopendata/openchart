/**
 * Family dispatch for `<Visualization>`: which component a spec belongs to, and the check
 * a draft must pass before it replaces a mounted component of another family. Only the
 * generic component imports this, so a single-family bundle never carries every compiler.
 */

import {
  isBarListSpec,
  isGeoMapSpec,
  isGraphSpec,
  isRaceSpec,
  isSankeySpec,
  isTableSpec,
  isTileMapSpec,
  type VizInput,
} from '@opendata-ai/openchart-core';
import { preflightBarList } from './barlist.js';
import { preflightChart } from './chart.js';
import { preflightGeoMap } from './geomap.js';
import { preflightGraph } from './graph.js';
import { preflightRace } from './race.js';
import { preflightSankey } from './sankey.js';
import { preflightTable } from './table.js';
import { preflightTileMap } from './tilemap.js';

/** The component family that renders a spec. Anything unrecognised renders as a chart. */
export type VizFamily =
  | 'table'
  | 'graph'
  | 'sankey'
  | 'tilemap'
  | 'barlist'
  | 'geomap'
  | 'race'
  | 'chart';

const PREFLIGHT: Record<VizFamily, (spec: unknown) => void> = {
  table: preflightTable,
  graph: preflightGraph,
  sankey: preflightSankey,
  tilemap: preflightTileMap,
  barlist: preflightBarList,
  geomap: preflightGeoMap,
  race: preflightRace,
  chart: preflightChart,
};

/** Reads the family from a draft, which may be malformed or not an object at all. */
export function familyOf(spec: VizInput): VizFamily {
  if (!spec || typeof spec !== 'object') return 'chart';
  if (isTableSpec(spec)) return 'table';
  if (isGraphSpec(spec)) return 'graph';
  if (isSankeySpec(spec)) return 'sankey';
  if (isTileMapSpec(spec)) return 'tilemap';
  if (isBarListSpec(spec)) return 'barlist';
  if (isGeoMapSpec(spec)) return 'geomap';
  if (isRaceSpec(spec)) return 'race';
  return 'chart';
}

/**
 * Checks a draft with its family's compiler before it replaces another family's component.
 *
 * @throws The compiler's `Invalid spec:` error, or the race's `RaceDataError`.
 */
export function preflightFamily(family: VizFamily, spec: unknown): void {
  PREFLIGHT[family](spec);
}

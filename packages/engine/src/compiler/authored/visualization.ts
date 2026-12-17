/** Full visualization dispatch for validation and migration. Single-family imports stay independent. */
import type { SpecFamily } from '../spec-family';
import type { AuthoredCheck } from './contract';
import {
  checkBarList,
  checkChart,
  checkGraph,
  checkLayer,
  checkMap,
  checkRace,
  checkSankey,
  checkTable,
  checkTileMap,
} from './index';

/** Each authored root except the separate sequence companion. */
export const visualizationChecks: Record<SpecFamily, AuthoredCheck> = {
  chart: checkChart,
  layer: checkLayer,
  table: checkTable,
  race: checkRace,
  graph: checkGraph,
  map: checkMap,
  barlist: checkBarList,
  sankey: checkSankey,
  tilemap: checkTileMap,
};

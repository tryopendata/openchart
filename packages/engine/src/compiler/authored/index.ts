/** Per-family structural checks before expansion of authored input. */
import type { AuthoredReport } from './contract';

function pending(_input: unknown): AuthoredReport {
  throw new Error('Structural validation is not implemented');
}

export {
  pending as checkBarList,
  pending as checkChart,
  pending as checkGraph,
  pending as checkLayer,
  pending as checkMap,
  pending as checkRace,
  pending as checkSankey,
  pending as checkSequence,
  pending as checkTable,
  pending as checkTileMap,
};

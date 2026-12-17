/** Per-family structural checks of authored input, before any shorthand expansion. */
import { checkAuthored } from './check';
import type { AuthoredReport } from './contract';
import * as rules from './generated/rules';

/** Checks a single-mark chart document against the published ChartSpec grammar. */
export function checkChart(input: unknown): AuthoredReport {
  return checkAuthored(rules.chart, input);
}

/** Checks a layered chart document against the published LayerSpec grammar. */
export function checkLayer(input: unknown): AuthoredReport {
  return checkAuthored(rules.layer, input);
}

/** Checks a table document against the published TableSpec grammar. */
export function checkTable(input: unknown): AuthoredReport {
  return checkAuthored(rules.table, input);
}

/** Checks a network graph document against the published GraphSpec grammar. */
export function checkGraph(input: unknown): AuthoredReport {
  return checkAuthored(rules.graph, input);
}

/** Checks a sankey document against the published SankeySpec grammar. */
export function checkSankey(input: unknown): AuthoredReport {
  return checkAuthored(rules.sankey, input);
}

/** Checks a tile map document against the published TileMapSpec grammar. */
export function checkTileMap(input: unknown): AuthoredReport {
  return checkAuthored(rules.tileMap, input);
}

/** Checks a geographic map document against the published GeoMapSpec grammar. */
export function checkMap(input: unknown): AuthoredReport {
  return checkAuthored(rules.map, input);
}

/** Checks a bar list document against the published BarListSpec grammar. */
export function checkBarList(input: unknown): AuthoredReport {
  return checkAuthored(rules.barList, input);
}

/** Checks a race document against the published RaceSpec grammar. */
export function checkRace(input: unknown): AuthoredReport {
  return checkAuthored(rules.race, input);
}

/** Checks a sequence companion document against the published SequenceSpec grammar. */
export function checkSequence(input: unknown): AuthoredReport {
  return checkAuthored(rules.sequence, input);
}

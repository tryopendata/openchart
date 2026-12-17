/**
 * Structural preflight per family: compile a draft with the family's own typed compiler
 * before the binding tears an instance down, so a rejected draft never replaces the view.
 * Each family imports only its compiler, which its mount already bundles. Sinks are silent
 * because the mount reports warnings again for the draft it accepts.
 */
import {
  type BarListSpec,
  type ChartSpec,
  type CompileOptions,
  type GeoMapSpec,
  type GraphSpec,
  isLayerSpec,
  type LayerSpec,
  type RaceSpec,
  type SankeySpec,
  type TableSpec,
  type TileMapSpec,
} from '@opendata-ai/openchart-core';
import {
  compileBarList,
  compileChart,
  compileGeoMap,
  compileGraph,
  compileLayer,
  compileSankey,
  compileTable,
  compileTileMap,
  prepareRace,
} from '@opendata-ai/openchart-engine';

// Spec checks don't depend on size; any valid viewport works.
const PREFLIGHT: CompileOptions = {
  width: 600,
  height: 400,
  onWarn() {},
  onDiagnostic() {},
};

/** @throws The engine's INVALID_SPEC error for a draft a chart mount would refuse. */
export function preflightChart(spec: ChartSpec | LayerSpec): void {
  if (spec && typeof spec === 'object' && isLayerSpec(spec)) compileLayer(spec, PREFLIGHT);
  else compileChart(spec, PREFLIGHT);
}

/** @throws The engine's INVALID_SPEC error for a draft a table mount would refuse. */
export function preflightTable(spec: TableSpec): void {
  compileTable(spec, PREFLIGHT);
}

/** @throws The engine's error for a draft a graph mount would refuse. */
export function preflightGraph(spec: GraphSpec): void {
  compileGraph(spec, PREFLIGHT);
}

/** @throws The engine's error for a draft a Sankey mount would refuse. */
export function preflightSankey(spec: SankeySpec): void {
  compileSankey(spec, PREFLIGHT);
}

/** @throws The engine's error for a draft a bar list mount would refuse. */
export function preflightBarList(spec: BarListSpec): void {
  compileBarList(spec, PREFLIGHT);
}

/** @throws The engine's error for a draft a tile map mount would refuse. */
export function preflightTileMap(spec: TileMapSpec): void {
  compileTileMap(spec, PREFLIGHT);
}

/** @throws The engine's error for a draft a geo map mount would refuse. */
export function preflightGeoMap(spec: GeoMapSpec): void {
  compileGeoMap(spec, PREFLIGHT);
}

/** @throws The engine's error, such as RaceDataError, for a draft a race mount would refuse. */
export function preflightRace(spec: RaceSpec): void {
  prepareRace(spec, { onWarn() {} });
}

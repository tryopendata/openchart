/**
 * @opendata-ai/openchart-vue
 *
 * Vue 3 adapter for openchart. Provides <Chart />, <DataTable />, <Graph />,
 * and <VizThemeProvider /> components that wrap the vanilla adapter with
 * Vue lifecycle management.
 *
 * Re-exports the full core type system and utilities so Vue consumers
 * only need a single @opendata-ai/openchart-vue dependency.
 */

// ---------------------------------------------------------------------------
// Core: full type system, theme, colors, locale, accessibility, helpers
// ---------------------------------------------------------------------------

export * from '@opendata-ai/openchart-core';

// ---------------------------------------------------------------------------
// Vanilla: export utilities (SVG/PNG/JPG/WebP/CSV)
// ---------------------------------------------------------------------------

export type {
  GeoMapCameraChangeMeta,
  InteractionMode,
  JPGExportOptions,
  LossyExportOptions,
  PlaybackController,
  PlaybackPeriod,
  PlaybackState,
  PNGExportOptions,
  RasterFormat,
  SelectOptions,
  SpecSequenceOptions,
  SVGExportOptions,
  WEBPExportOptions,
} from '@opendata-ai/openchart-vanilla';
export {
  ExportFormatUnsupportedError,
  exportCSV,
  exportJPG,
  exportPNG,
  exportSpecSequence,
  exportSVG,
  exportSVGWithFonts,
  exportWEBP,
} from '@opendata-ai/openchart-vanilla';

// ---------------------------------------------------------------------------
// Engine: compile API and types not covered by core
// ---------------------------------------------------------------------------

export type {
  ChartRenderer,
  ChartRendererKey,
  CompiledGraphEdge,
  CompiledGraphNode,
  CompileResult,
  GraphCompilation,
  MapTopologyOptions,
  NormalizedBarListSpec,
  NormalizedChartSpec,
  NormalizedChrome,
  NormalizedGeoMapSpec,
  NormalizedGraphSpec,
  NormalizedSankeySpec,
  NormalizedSpec,
  NormalizedTableSpec,
  NormalizedTileMapSpec,
  SimulationConfig,
  ValidationError,
  ValidationErrorCode,
  ValidationResult,
} from '@opendata-ai/openchart-engine';
export {
  clearRenderers,
  compile,
  compileBarList,
  compileChart,
  compileGeoMap,
  compileGraph,
  compileSankey,
  compileTable,
  compileTileMap,
  getChartRenderer,
  normalizeSpec,
  registerChartRenderer,
  toMapTopology,
  validateSpec,
} from '@opendata-ai/openchart-engine';
export type { BarListProps, BarListRowEvent } from './BarList';
export { BarList } from './BarList';
// Components
export type { ChartProps } from './Chart';
export { Chart } from './Chart';
export type { ChartStoryProps } from './ChartStory';
// Scrollytelling
export { ChartStory } from './ChartStory';
// Composables
export type { UseChartOptions, UseChartReturn } from './composables/useChart';
export { useChart } from './composables/useChart';
export { useDarkMode } from './composables/useDarkMode';
export type { GraphHandle, UseGraphReturn } from './composables/useGraph';
export { useGraph } from './composables/useGraph';
export type { UseTableReturn } from './composables/useTable';
export { useTable } from './composables/useTable';
export type { UseTableStateOptions, UseTableStateReturn } from './composables/useTableState';
export { useTableState } from './composables/useTableState';
// Context (injection keys and composables)
export { useVizDarkMode, useVizTheme, VizDarkModeKey, VizThemeKey } from './context';
export type { DataTableProps } from './DataTable';
export { DataTable } from './DataTable';
export type { GeoMapProps } from './GeoMap';
export { GeoMap } from './GeoMap';
export type { GraphProps } from './Graph';
export { Graph } from './Graph';
export type { RaceProps } from './Race';
export { Race } from './Race';
export type { SankeyProps } from './Sankey';
export { Sankey } from './Sankey';
export type { VizThemeProviderProps } from './ThemeProvider';
export { VizThemeProvider } from './ThemeProvider';
export type { TileMapProps } from './TileMap';
export { TileMap } from './TileMap';
export type { VisualizationProps } from './Visualization';
export { Visualization } from './Visualization';

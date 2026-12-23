/**
 * @opendata-ai/openchart-engine
 *
 * Headless computation engine that takes a declarative spec and produces
 * structured layout objects (ChartLayout, TableLayout, GraphCompilation).
 *
 * The engine does pure math and data transformation. It knows nothing about
 * the DOM, React, or any rendering target.
 */

// ---------------------------------------------------------------------------
// Main compile API
// ---------------------------------------------------------------------------

export {
  compileBarList,
  compileChart,
  compileGeoMap,
  compileGraph,
  compileLayer,
  compileSankey,
  compileTable,
  compileTileMap,
  expandSpecSugar,
  layoutRace,
  prepareRace,
  RaceDataError,
  type RaceModel,
  raceFrameAt,
  raceGeometryAt,
} from './compile';
export { inspectSpec } from './compile/inspect';
export type {
  InspectedChannels,
  InspectedChart,
  InspectedDefinition,
  InspectedField,
  InspectedLayer,
  InspectedNode,
  InspectedOrigin,
  InspectedOverride,
  InspectedTransform,
  InspectOptions,
  InspectResult,
} from './compile/inspect-types';
export { resolveLayerTheme } from './compile/layer';
// Lazy edge-tooltip builder (graph edge hover content on demand).
export { buildEdgeTooltip } from './graphs/compile-graph';
// Shared playback layer (periods, value matrix, interpolation, timing) used by
// the race and by time-encoded charts and maps.
export * from './playback';
export { raceA11y, raceA11yLeaders } from './race/a11y';
export { resolveDefaultTableSort } from './tables/compile-table';

// ---------------------------------------------------------------------------
// Animation resolution
// ---------------------------------------------------------------------------

export {
  clampStaggerDelay,
  ENTER_DEFAULTS,
  EXIT_DEFAULTS,
  MAX_TOTAL_STAGGER_MS,
  resolveAnimation,
  UPDATE_DEFAULTS,
} from './compiler/animation';

// ---------------------------------------------------------------------------
// Mark keying for data-update transitions
// ---------------------------------------------------------------------------

export { dedupeKeys, serializeKeyValue } from './compiler/keys';

// ---------------------------------------------------------------------------
// Geometry helpers for path reconstruction
// ---------------------------------------------------------------------------

export { buildAreaPath, buildLinePath } from './charts/line/curves';
export { buildArcPath } from './charts/pie/compute';

// ---------------------------------------------------------------------------
// Graph compilation types
// ---------------------------------------------------------------------------

export type {
  CompiledGraphEdge,
  CompiledGraphNode,
  GraphCompilation,
  SimulationConfig,
} from './graphs/types';
export { MAX_3D_NODES } from './graphs/types';

// ---------------------------------------------------------------------------
// Sankey compilation types
// ---------------------------------------------------------------------------

export type { NormalizedSankeySpec } from './sankey/types';

// ---------------------------------------------------------------------------
// TileMap compilation types
// ---------------------------------------------------------------------------

export type { NormalizedBarListSpec } from './barlist/types';

export type { NormalizedGeoMapSpec } from './geo/types';

export type { NormalizedTileMapSpec } from './tilemap/types';

// ---------------------------------------------------------------------------
// Annotations
// ---------------------------------------------------------------------------

export type { AnnotationContext } from './annotations/compute';
export {
  ARROWHEAD_LENGTH,
  DEFAULT_ANNOTATION_FONT_SIZE,
  DEFAULT_LINE_HEIGHT,
} from './annotations/constants';
export type { AnnotationMeasureTextFn, ArrowheadPoints } from './annotations/geometry';
export { computeArrowheadPoints, heuristicMeasure } from './annotations/geometry';
export type { ObstacleKind, PlacementObstacle } from './annotations/placement';
export type { RichSpan } from './annotations/rich-text';
export { BOLD_SPAN_FONT_WEIGHT, parseAnnotationSpans } from './annotations/rich-text';

// ---------------------------------------------------------------------------
// Compiler pipeline (spec validation, normalization, generic compile)
// ---------------------------------------------------------------------------

export type {
  CompileResult,
  NormalizedChartSpec,
  NormalizedChrome,
  NormalizedGraphSpec,
  NormalizedSpec,
  NormalizedTableSpec,
  ValidationError,
  ValidationErrorCode,
  ValidationResult,
} from './compiler/index';
export {
  compile,
  flattenLayers,
  normalizeSpec,
  validateSpec,
} from './compiler/index';
export { AUTO_CANVAS_THRESHOLD } from './compiler/mark-render-mode';

// ---------------------------------------------------------------------------
// Chart renderer plugin API
// ---------------------------------------------------------------------------

export type { ChartRenderer, ChartRendererKey } from './charts/registry';
export {
  clearRenderers,
  getChartRenderer,
  registerChartRenderer,
} from './charts/registry';

// ---------------------------------------------------------------------------
// Legend geometry
// ---------------------------------------------------------------------------

// Used by the vanilla mount to compute facet height growth for auto-height
// figures; single-sourcing avoids constant divergence with facet.ts.
export { facetMinHeight } from './layout/facet';
// Used by the vanilla mount to compute the top-legend block when growing
// auto-height figures; exporting it keeps the gap math single-sourced.
export { legendGap } from './legend/wrap';

// ---------------------------------------------------------------------------
// Data transforms
// ---------------------------------------------------------------------------

export {
  evaluatePredicate,
  isConditionalValueDef,
  resolveConditionalValue,
  runBin,
  runCalculate,
  runDownsample,
  runFilter,
  runTimeUnit,
  runTransforms,
} from './transforms';

// ---------------------------------------------------------------------------
// Re-export core types for convenience
// ---------------------------------------------------------------------------

export type {
  A11yDescriptionConfig,
  AnnotationPlacementTool,
  BarListLayout,
  BarListSpec,
  ChartLayout,
  ChartSpec,
  ChromeAlign,
  CompileOptions,
  CompileTableOptions,
  GeoMapLayout,
  GeoMapSpec,
  GraphLayout,
  GraphSpec,
  LayerSpec,
  LogoPosition,
  ResolvedChromeLogo,
  SankeyLayout,
  SankeySpec,
  SupportedLocale,
  TableLayout,
  TableSpec,
  ThemeLogo,
  TileMapLayout,
  TileMapSpec,
  TimeTickInterval,
  TimeTickStep,
  VizSpec,
} from '@opendata-ai/openchart-core';
export {
  isSafeLogoSource,
  isSupportedLocale,
  matchLocale,
  SUPPORTED_LOCALES,
} from '@opendata-ai/openchart-core';
export type { AnnotationEditContext } from './annotations/edit-context';
export {
  createAnnotationEditContext,
  inverseLabelPlacement,
  previewAnnotationMove,
  previewConnectorBend,
  previewConnectorOffset,
} from './annotations/edit-context';
export { diagnoseChart } from './design/diagnostics';
export type { ObservationComparison } from './design/identity';
export {
  compareObservations,
  linkedEntityKeys,
  observationKey,
  reconcileReaderSelection,
  resolveObservationIdentities,
} from './design/identity';
export type { AppliedSpecPatch } from './design/patch';
export { applySpecPatch } from './design/patch';
export type { ReaderPanelIndex, ReaderSliceIndex } from './design/reader-slices';
export {
  buildReaderSliceIndex,
  compareReaderValues,
  nearestReaderSlice,
  readerDomainValue,
  readerSliceByKey,
  reconcileReaderSlices,
} from './design/reader-slices';
export type { RecommendationResult, RecommendationRoles } from './design/recommend';
export { recommendCompositions } from './design/recommend';
export { geoColorKeyPosition } from './geo/color-key';
export type { MapTopologyOptions } from './geo/feature-source';
export { toMapTopology } from './geo/feature-source';
/** Flow outline and centerline shapes carried by compiled map line geometry. */
export type { FlowShapeGeometry, ScreenPoint } from './geo/line-geometry';
export { resolveGeoOverlay } from './geo/overlay-layout';
/** Point symbol geometry in map-local coordinates. */
export { pointShapeBounds, pointShapeContains, pointShapePath } from './geo/point-shapes';
export type { GeoReaderIndex, GeoReaderRecord } from './geo/reader-index';
export { buildGeoReaderIndex, queryGeoReaderRecords } from './geo/reader-index';
export { migrateCircleMarks } from './migration/circle-marks';
export { migrateRaceTiming } from './migration/race-timing';
export type { SpecRepair } from './migration/v8';
export { migrateSpecV8 } from './migration/v8';
export type { MigrationOptions, MigrationResult } from './migration/v9';
export { migrateSpecV9 } from './migration/v9';
export { migrateSpecV10 } from './migration/v10';
export { sequenceCapability } from './sequence/capability';
export { prepareSequence } from './sequence/prepare';
export type {
  PreparedSequence,
  SequenceCapability,
  SequenceDomains,
  SequenceTarget,
} from './sequence/types';
export { validateSequence } from './sequence/validate';
export { sharedTooltipFields } from './tooltips/metadata';

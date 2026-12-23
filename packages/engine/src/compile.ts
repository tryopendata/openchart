/**
 * Main compile API: the public entry points for the engine.
 *
 * Pipeline for charts (see ./compile/chart.ts for the phases):
 *   validate spec -> normalize -> resolve theme -> dark mode adapt ->
 *   filter data -> resolveLayoutPlan (measure real labels) ->
 *   compute dimensions (with plan) -> placeLegend ->
 *   compute scales -> compute axes (with pinned ticks) -> compute gridlines ->
 *   get chart renderer -> compute marks -> compute a11y -> return ChartLayout
 *
 * Table compiler handles full data pipeline (sort, search, pagination, visual enhancements).
 */

import type {
  BarListLayout,
  ChartInput,
  ChartLayout,
  CompileOptions,
  CompileTableOptions,
  DesignDiagnostic,
  GeoMapLayout,
  LayerInput,
  LayerSpec,
  SankeyLayout,
  TableLayout,
  TileMapLayout,
} from '@opendata-ai/openchart-core';
import { compileBarList as compileBarListImpl } from './barlist/compile-barlist';
import { compileChartInternal } from './compile/chart';
import { resolveHeadlessPaint } from './compile/headless-paint';
import type { InternalCompileOptions } from './compile/internal-options';
import { compileLayer as compileLayerImpl } from './compile/layer';
import type { LayerDocument } from './compile/layer-diagnostics';
import { applySpecSize } from './compile/prepare';
import { emitSpecWarnings, expandLayerDocument } from './compile/spec-sugar';
import {
  reportThemeSources,
  requestedViewport,
  resolveCompileTheme,
} from './compile/theme-sources';
import { WARNINGS, warningScope } from './compile/warnings';
import { compileTimeChart } from './compile-chart-time';
import { checkTable } from './compiler/authored';
import { assertChartInput } from './compiler/chart-kind';
import { assertAuthoredKind, normalizeCheckedKind } from './compiler/kind';
import { normalizeTableSpec } from './compiler/normalize';
import { specFamily } from './compiler/spec-family';
import { isSpecObject } from './compiler/validation/collect';
import { validateTableSpec } from './compiler/validation/table';
import { tableColumnDiagnostics } from './compiler/validation/table-columns';
import { noteCapacityDiagnostic } from './design/diagnostics';
import { compileGeoMapFrame } from './geo/compile-geo-map';
import { compileGraph as compileGraphImpl } from './graphs/compile-graph';
import type { GraphCompilation } from './graphs/types';
import { isNoteOverflowDiagnostic } from './layout/budget';
import {
  compileGeoMapAtPlayhead,
  compileTileMapAtPlayhead,
  hasMapTimeEncoding,
} from './playback/map-playback';
import { hasTimeEncoding, playbackWithoutTimeWarning } from './playback/time-spec';
import { compileSankey as compileSankeyImpl } from './sankey/compile-sankey';
import { compileTableLayout } from './tables/compile-table';
import { compileTileMapFrame } from './tilemap/compile-tilemap';

// Spec sugar implementation lives in ./compile/spec-sugar; re-exported here so
// existing deep imports (`import { expandEncodingSugar } from '.../compile'`)
// keep working.
export { expandEncodingSugar, expandSpecSugar } from './compile/spec-sugar';
export { RaceDataError } from './race/errors';
export { raceFrameAt, raceGeometryAt } from './race/geometry';
export { layoutRace } from './race/layout';
export { prepareRace } from './race/prepare';
export type { RaceModel } from './race/types';

// ---------------------------------------------------------------------------
// Chart compilation
// ---------------------------------------------------------------------------

/**
 * Compile a chart spec into a ChartLayout.
 *
 * This is the main engine entry point. Takes a raw spec (any shape,
 * validated at runtime) and compile options, produces a fully resolved
 * ChartLayout with positions, colors, and marks ready for rendering.
 *
 * @param spec - Raw chart spec (validated and normalized internally).
 * @param optionsInput - Compile options (width, height, theme, darkMode).
 *   Top-level spec width/height, when present, override the option values.
 * @returns ChartLayout with all computed positions.
 * @throws Error if spec is invalid or not a chart type.
 */
export function compileChart(spec: unknown, optionsInput: CompileOptions): ChartLayout {
  if (isSpecObject(spec) && specFamily(spec) === 'layer')
    return compileLayerDocument(spec, optionsInput);
  // The raw document is checked once here; every internal compile it starts trusts it.
  assertChartInput(spec);
  return reportThemeSources(
    optionsInput,
    (checked) => {
      const { spec: painted, options } = resolveHeadlessPaint(spec, checked, CHART_PAINT);
      // Fixes target the document as authored, before paint resolution.
      const internal = { ...options, authoredSpec: spec };
      // Playback charts compile once over every period and draw one frame; the envelope
      // compile inside goes through compileChartInternal without `time`, so this never recurses.
      return hasTimeEncoding(painted)
        ? compileTimeChart(painted as ChartInput, internal)
        : compileChartInternal(painted, internal);
    },
    chartViewport,
  );
}

/** Charts interpolate a continuous color channel's range unless a scale type says otherwise. */
const CHART_PAINT = { rampsByDefault: true };

function chartViewport(layout: Pick<ChartLayout, 'dimensions'>) {
  return layout.dimensions;
}

// ---------------------------------------------------------------------------
// Layer compilation
// ---------------------------------------------------------------------------

/**
 * Compile a layered chart spec into one ChartLayout.
 *
 * The raw document is checked once, in context: inherited data, channels and transforms are
 * validated against the leaves that use them, and errors name the layer that authored the
 * field. Leaf compiles then trust that check.
 *
 * @throws {Error} "Invalid spec:" with one line per error; the wrong-compiler error when the
 *   spec belongs to another typed family.
 */
export function compileLayer(spec: LayerInput, options: CompileOptions): ChartLayout {
  return compileLayerDocument(spec, options);
}

function compileLayerDocument(spec: unknown, options: CompileOptions): ChartLayout {
  assertLayerInput(spec);
  return reportThemeSources(
    options,
    (checked) => {
      const painted = resolveHeadlessPaint(spec, checked, CHART_PAINT);
      const scope = warningScope(checked.onWarn);
      const expanded = expandLayerDocument(painted.spec, scope) as unknown as LayerSpec;
      // Fixes target the document as authored, before paint resolution.
      return compileCheckedLayer(spec, expanded, {
        ...painted.options,
        [WARNINGS]: { ...scope, root: spec },
      });
    },
    chartViewport,
  );
}

function compileCheckedLayer(
  spec: LayerDocument,
  expanded: LayerSpec,
  options: InternalCompileOptions,
): ChartLayout {
  const resolvedOptions = applySpecSize(expanded, options);
  // Leaves can each report the overflow of the shared note band; keep one.
  let noteOverflow: DesignDiagnostic | undefined;
  const layout = compileLayerImpl(
    expanded,
    {
      ...resolvedOptions,
      onDiagnostic: options.onDiagnostic
        ? (diagnostic) => {
            // Report note exhaustion against the assembled figure, not intermediate leaves.
            if (diagnostic.code !== 'layout.note-capacity') options.onDiagnostic!(diagnostic);
            else if (isNoteOverflowDiagnostic(diagnostic)) noteOverflow ??= diagnostic;
          }
        : undefined,
    },
    compileChartInternal,
    spec,
  );
  const diagnostic = noteCapacityDiagnostic(layout) ?? noteOverflow;
  if (diagnostic) options.onDiagnostic?.(diagnostic);
  return layout;
}

/** Check a layer document at the authored boundary, in context. */
function assertLayerInput(spec: unknown): asserts spec is Record<string, unknown> & LayerDocument {
  if (isSpecObject(spec) && specFamily(spec) === 'chart')
    throw new Error(
      'compileLayer received a chart spec without a layer array. Use compileChart instead.',
    );
  assertChartInput(spec);
}

// ---------------------------------------------------------------------------
// Table compilation
// ---------------------------------------------------------------------------

export const TABLE_KIND = {
  check: checkTable,
  type: 'table',
  validate: validateTableSpec,
  normalize: normalizeTableSpec,
  repairs: tableColumnDiagnostics,
};

/**
 * Compile a table spec into a TableLayout.
 *
 * Validates and normalizes the spec, resolves the theme, then delegates
 * to compileTableLayout for the full pipeline: column resolution, search,
 * sort, pagination, cell formatting, and visual enhancements.
 *
 * @param spec - Raw table spec.
 * @param options - Compile options with sort, search, pagination state.
 * @returns Fully resolved TableLayout.
 */
export function compileTable(spec: unknown, options: CompileTableOptions): TableLayout {
  assertAuthoredKind(spec, TABLE_KIND, TABLE_WRONG_TYPE);
  return reportThemeSources(
    options,
    (checked) => {
      const painted = resolveHeadlessPaint(spec, checked);
      const { spec: tableSpec, warnings: normalizeWarnings } = normalizeCheckedKind(
        painted.spec,
        TABLE_KIND,
      );
      emitSpecWarnings(normalizeWarnings, options.onWarn);

      // Resolve watermark: spec-level wins, then options, then default true
      const rawWatermark = spec.watermark;
      const watermark =
        rawWatermark !== undefined ? tableSpec.watermark : (options.watermark ?? true);
      return compileTableLayout(
        { ...tableSpec, watermark },
        painted.options,
        resolveCompileTheme(tableSpec.theme, painted.options, tableSpec.locale),
      );
    },
    (layout) => ({ width: layout.width ?? options.width, height: options.height }),
  );
}

const TABLE_WRONG_TYPE = 'compileTable received a non-table spec. Use compileChart instead.';

// ---------------------------------------------------------------------------
// Graph compilation
// ---------------------------------------------------------------------------

/**
 * Compile a graph spec into a GraphCompilation.
 *
 * The graph pipeline resolves visual properties (size, color, stroke) for
 * nodes and edges, assigns communities, and builds legend/tooltip/a11y data.
 * Unlike charts, the output does NOT include x/y positions since the force
 * simulation in the adapter handles layout at runtime.
 *
 * @param spec - Raw graph spec (validated and normalized internally).
 * @param options - Compile options (width, height, theme, darkMode).
 * @returns GraphCompilation with resolved visual properties and simulation config.
 * @throws Error if spec is invalid or not a graph type.
 */
export function compileGraph(spec: unknown, options: CompileOptions): GraphCompilation {
  return reportThemeSources(
    options,
    (checked) => compileGraphImpl(spec, checked),
    requestedViewport,
  );
}

// ---------------------------------------------------------------------------
// Sankey compilation
// ---------------------------------------------------------------------------

/**
 * Compile a sankey spec into a SankeyLayout.
 *
 * Takes a raw sankey spec, validates, normalizes, resolves theme and chrome,
 * runs the d3-sankey layout algorithm, builds node/link marks with colors and
 * labels, and returns a SankeyLayout ready for rendering.
 *
 * @param spec - Raw sankey spec (validated and normalized internally).
 * @param options - Compile options (width, height, theme, darkMode).
 * @returns SankeyLayout with computed positions and visual properties.
 * @throws Error if spec is invalid or not a sankey type.
 */
export function compileSankey(spec: unknown, options: CompileOptions): SankeyLayout {
  return reportThemeSources(options, (checked) => compileSankeyImpl(spec, checked), chartViewport);
}

// ---------------------------------------------------------------------------
// TileMap compilation
// ---------------------------------------------------------------------------

/**
 * Compile a tilemap spec into a TileMapLayout.
 *
 * Takes a raw tilemap spec, validates, normalizes, resolves theme and chrome,
 * computes tile positions, builds tile marks with colors and labels, and
 * returns a TileMapLayout ready for rendering. A spec with `encoding.time` compiles one
 * frame of its playback: `options.playbackT`, else the final period.
 *
 * @param spec - Raw tilemap spec (validated and normalized internally).
 * @param options - Compile options (width, height, theme, darkMode).
 * @returns TileMapLayout with computed positions and visual properties.
 * @throws Error if spec is invalid or not a tilemap type.
 */
export function compileTileMap(spec: unknown, options: CompileOptions): TileMapLayout {
  return reportThemeSources(
    options,
    (checked) => {
      if (hasTimeEncoding(spec)) return compileTileMapAtPlayhead(spec, checked);
      const ignored = playbackWithoutTimeWarning(spec, 'encoding.time');
      if (ignored) emitSpecWarnings([ignored], checked.onWarn);
      return compileTileMapFrame(spec, checked);
    },
    mapViewport,
  );
}

function mapViewport(layout: { width: number; height: number }) {
  return { width: layout.width, height: layout.height };
}

// ---------------------------------------------------------------------------
// Map compilation
// ---------------------------------------------------------------------------

/**
 * Compile a map spec into a GeoMapLayout.
 *
 * Takes a raw map spec, validates, normalizes, resolves theme and chrome,
 * projects geo features, joins data, builds feature marks with color fills,
 * and returns a GeoMapLayout ready for rendering. A spec with `encoding.time` or
 * `points.time` compiles one frame of its playback: `options.playbackT`, else the final period.
 *
 * @param spec - Raw map spec (validated and normalized internally).
 * @param options - Compile options (width, height, theme, darkMode).
 * @returns GeoMapLayout with computed positions and visual properties.
 * @throws Error if spec is invalid or not a map type, and `GeoViewGeometryError` when the
 *   authored views have no positive frame.
 */
export function compileGeoMap(spec: unknown, options: CompileOptions): GeoMapLayout {
  return reportThemeSources(
    options,
    (checked) => {
      if (hasMapTimeEncoding(spec)) return compileGeoMapAtPlayhead(spec, checked);
      const ignored = playbackWithoutTimeWarning(spec, 'encoding.time or points.time');
      if (ignored) emitSpecWarnings([ignored], checked.onWarn);
      return compileGeoMapFrame(spec, checked);
    },
    mapViewport,
  );
}

// ---------------------------------------------------------------------------
// BarList compilation
// ---------------------------------------------------------------------------

/**
 * Compile a barlist spec into a BarListLayout.
 *
 * Takes a raw barlist spec, validates, normalizes, resolves theme and chrome,
 * computes row layout with proportional bars, builds tooltips, and returns
 * a BarListLayout ready for rendering.
 *
 * @param spec - Raw barlist spec (validated and normalized internally).
 * @param options - Compile options (width, height, theme, darkMode).
 * @returns BarListLayout with computed positions and visual properties.
 * @throws Error if spec is invalid or not a barlist type.
 */
export function compileBarList(spec: unknown, options: CompileOptions): BarListLayout {
  return compileBarListImpl(spec, options);
}

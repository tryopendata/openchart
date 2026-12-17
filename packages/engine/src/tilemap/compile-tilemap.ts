import { resolveHeadlessPaint } from '../compile/headless-paint';
import { resolveThemeScheme } from '../compile/theme-scheme';
import { resolveCompileTheme } from '../compile/theme-sources';
import { checkTileMap } from '../compiler/authored';
import { localeWarnings } from '../compiler/validation/locale';
/**
 * TileMap compilation pipeline.
 *
 * Takes a raw tilemap spec (unknown shape), validates, normalizes, resolves
 * theme, computes chrome, builds a color scale, computes tile positions and
 * marks, builds legend and tooltips, and returns a TileMapLayout.
 *
 * Supports two color modes:
 * - Quantitative (default): opacity-based encoding with a single base color
 * - Categorical: distinct fill colors per category (via `colors` map or
 *   `encoding.color` channel)
 *
 * Pipeline:
 *   validate -> normalize -> resolve theme -> dark mode adapt ->
 *   compute chrome -> extract data -> build color scale -> compute positions ->
 *   build tile marks -> legend -> tooltips -> a11y -> animation ->
 *   return TileMapLayout
 */

import type {
  CategoricalLegendLayout,
  CompileOptions,
  GradientColorStop,
  GradientLegendLayout,
  LegendEntry,
  ResolvedAnimation,
  ResolvedTheme,
  TextStyle,
  TileMapLayout,
  TileMapTileMark,
  TooltipContent,
  TooltipField,
} from '@opendata-ai/openchart-core';
import {
  CATEGORICAL_PALETTE,
  computeChrome,
  computeFieldFormatContext,
  estimateTextWidth,
  getBreakpoint,
  pickLabelColor,
  SEQUENTIAL_PALETTES,
} from '@opendata-ai/openchart-core';
import { HPAD_COMPACT_FRACTION, HPAD_COMPACT_MIN } from '@opendata-ai/openchart-core/internal';
import { interpolateRgb } from 'd3-interpolate';
import { scaleLinear } from 'd3-scale';
import { applySpecSize } from '../compile/prepare';
import { emitSpecWarnings, expandTypedSpecSugar } from '../compile/spec-sugar';
import { resolveAnimation } from '../compiler/animation';
import { assertAuthoredKind, assertKindType, normalizeCheckedKind } from '../compiler/kind';
import { normalizeTileMapSpec } from '../compiler/normalize';
import { validateTileMapSpec } from '../compiler/validation/tilemap';
import { finiteNumber } from '../data/finite-number';
import { resolveFieldFormatter } from '../format/field-format';
import { resolveChromeLayout } from '../layout/shared';
import { compileTileMapAtPlayhead } from '../playback/map-playback';
import type { TileMapPlaybackScope } from '../playback/map-types';
import { hasTimeEncoding, playbackWithoutTimeWarning } from '../playback/time-spec';
import { computeTilePositions, STATE_CODE_SET, STATE_NAMES, US_STATE_TILES } from './layout';
import type { NormalizedTileMapSpec } from './types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Tiles are data cells, not buttons. 6px on a 40px tile is a chip; 2px reads as
 * a square with the corner softened, which is what a heat grid wants.
 */
const TILE_CORNER_RADIUS = 2;

/**
 * Tiles with data carry no stroke: the grid gaps already separate them, and a
 * per-tile hairline on top of the gap draws the grid twice. Empty tiles keep a
 * 1px outline so "no data" reads as an empty box rather than a pale value.
 */
const TILE_STROKE_WIDTH = 0;
const NO_DATA_STROKE_WIDTH = 1;
/** Gap between the gradient bar and the detached "no data" swatch. */
const NO_DATA_BAR_GAP = 12;

/** Gap between the "no data" swatch and its label. */
const NO_DATA_LABEL_GAP = 5;

const LEGEND_SWATCH_SIZE = 10;
const LEGEND_SWATCH_GAP = 6;
const LEGEND_ENTRY_GAP = 16;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * The color a fill at `fillOpacity` actually paints as, over the theme's own
 * canvas. Label contrast has to be judged against this, never against the
 * undimmed fill.
 */
function blendOnSurface(fill: string, fillOpacity: number, theme: ResolvedTheme): string {
  const surface = theme.colors.neutral.surface;
  if (fillOpacity >= 1) return fill;
  try {
    return interpolateRgb(surface, fill)(fillOpacity);
  } catch {
    return fill;
  }
}

/**
 * In chromeLayout 'grow' mode, ensure the content-driven SVG height grows by at
 * least the full chrome height. The tile grid is width-constrained, so growing
 * the plot area alone may not lengthen the SVG; without this floor a grow-mode
 * tilemap on a narrow container would render identically to subtract mode. In
 * 'subtract' mode the content height is returned unchanged.
 */
/**
 * Vertical placement of the tile grid plus its legend inside the plot area.
 * Without an explicit spec height the block sits at the top and the figure is
 * as tall as its content. With one, the block is centred in the plot area and
 * the content bottom stays at the plot area's bottom, so extra height becomes
 * even padding instead of taller tiles.
 */
function placeGridBlock(
  area: { y: number; height: number },
  blockHeight: number,
  hasExplicitHeight: boolean,
): { tileGridOffsetY: number; contentBottom: number } {
  if (!hasExplicitHeight) return { tileGridOffsetY: area.y, contentBottom: area.y + blockHeight };
  const tileGridOffsetY = area.y + Math.max(0, area.height - blockHeight) / 2;
  return {
    tileGridOffsetY,
    contentBottom: Math.max(area.y + area.height, tileGridOffsetY + blockHeight),
  };
}

function growContentHeight(
  contentHeight: number,
  chromeLayout: 'subtract' | 'grow' | 'notes',
  budgetHeight: number,
  chrome: { topHeight: number; bottomHeight: number },
): number {
  if (chromeLayout !== 'grow') return contentHeight;
  return Math.max(contentHeight, budgetHeight + chrome.topHeight + chrome.bottomHeight);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export const TILE_MAP_KIND = {
  check: checkTileMap,
  type: 'tilemap',
  validate: validateTileMapSpec,
  normalize: normalizeTileMapSpec,
};

export const TILE_MAP_WRONG_TYPE =
  'compileTileMap received a non-tilemap spec. Use compileChart, compileTable, compileGraph, or compileSankey instead.';

/**
 * Compile a tilemap spec into a TileMapLayout.
 *
 * @param spec - Raw tilemap spec (validated and normalized internally).
 * @param options - Compile options (width, height, theme, darkMode).
 * @returns TileMapLayout with computed positions and visual properties.
 * @throws Error if spec is invalid or not a tilemap type.
 */
export function compileTileMap(spec: unknown, options: CompileOptions): TileMapLayout {
  // A spec with encoding.time compiles one frame of its playback (options.playbackT, else
  // the final period).
  if (hasTimeEncoding(spec)) return compileTileMapAtPlayhead(spec, options);
  const ignored = playbackWithoutTimeWarning(spec, 'encoding.time');
  if (ignored) emitSpecWarnings([ignored], options.onWarn);
  return compileTileMapFrame(spec, options);
}

/**
 * Compile one tile map frame. `scope` is how a playback run freezes the value scale over
 * every period and reads the tile builder back; without it this is the plain static compile
 * of authored input. A frame compiled with `scope` must derive from a spec its run checked.
 *
 * @throws Error if spec is invalid or not a tilemap type.
 */
export function compileTileMapFrame(
  authored: unknown,
  optionsInput: CompileOptions,
  scope?: TileMapPlaybackScope,
): TileMapLayout {
  // 1. Check authored input against the tile map grammar before deprecated top-level sugar
  // (valueFormat -> encoding.value.format) expands. A playback frame (`scope` set) is
  // derived from a spec its run already checked, so it skips that pass. Then validate and
  // normalize via the shared compiler pipeline. Surface any normalize warnings (e.g. "only
  // N of M rows have valid US state codes", mixed-type coercion) the same way the chart
  // path does; without this the primary "your data did not map" diagnostic is computed
  // and then dropped.
  // Authored paint resolves once, after the check; a playback frame derives from a run that
  // resolved it.
  if (scope) assertKindType(authored, TILE_MAP_KIND.type, TILE_MAP_WRONG_TYPE);
  else assertAuthoredKind(authored, TILE_MAP_KIND, TILE_MAP_WRONG_TYPE);
  const painted = scope
    ? { spec: authored, options: optionsInput }
    : resolveHeadlessPaint(authored, optionsInput);
  const { spec } = painted;
  const options = applySpecSize(spec, painted.options);
  const sugarWarnings: string[] = [];
  const expandedSpec = expandTypedSpecSugar(spec, sugarWarnings);
  const { spec: tilemapSpec, warnings } = normalizeCheckedKind(expandedSpec, TILE_MAP_KIND);
  emitSpecWarnings(
    [
      ...sugarWarnings,
      ...warnings,
      ...localeWarnings(tilemapSpec.locale ?? options.theme?.locale ?? tilemapSpec.theme?.locale),
    ],
    options.onWarn,
  );

  // Resolve watermark: explicit spec value wins, then options fallback, then default true.
  const rawWatermark = spec.watermark;
  const watermark =
    rawWatermark !== undefined ? tilemapSpec.watermark : (options.watermark ?? true);

  // 2. Resolve theme
  const theme: ResolvedTheme = resolveCompileTheme(tilemapSpec.theme, options, tilemapSpec.locale);

  const isDarkMode = options.darkMode;

  // 3. Compute chrome
  const chrome = computeChrome(
    tilemapSpec.chrome,
    theme,
    options.width,
    options.measureText,
    'full',
    undefined,
    watermark,
  );

  // 4. Compute drawing area (total space minus chrome)
  // On compact (mobile) widths, reclaim horizontal space by shrinking the
  // padding — every reclaimed pixel widens the tiles, which are width-bound at
  // these sizes. Mirrors how the chart pipeline uses HPAD_COMPACT_* on narrow
  // viewports. The tile-area, chrome, and content-height math all read this one
  // value, so overriding it here keeps every derived measurement consistent.
  const padding =
    getBreakpoint(options.width) === 'compact'
      ? Math.max(HPAD_COMPACT_MIN, Math.round(theme.spacing.padding * HPAD_COMPACT_FRACTION))
      : theme.spacing.padding;
  // In 'grow' mode the plot keeps the full height budget (chrome is not
  // subtracted), and the returned SVG height grows when the plot area is taller.
  // An explicit spec height centres the grid block in the plot area in every mode
  // (see placeGridBlock).
  const chromeLayout = resolveChromeLayout(tilemapSpec, options);
  const hasExplicitHeight = typeof expandedSpec.height === 'number';
  const fullArea = {
    x: padding,
    y: padding + chrome.topHeight,
    width: options.width - padding * 2,
    height:
      chromeLayout === 'grow'
        ? options.height - padding * 2
        : options.height - chrome.topHeight - chrome.bottomHeight - padding * 2,
  };

  // Guard against negative dimensions
  if (fullArea.width <= 0 || fullArea.height <= 0) {
    return emptyLayout(chrome, theme, options, watermark);
  }

  // 5. Detect categorical vs quantitative mode
  const isCategorical =
    tilemapSpec.encoding.color !== undefined || tilemapSpec.colors !== undefined;

  if (isCategorical) {
    return compileCategorical(
      tilemapSpec,
      options,
      theme,
      chrome,
      fullArea,
      isDarkMode,
      watermark,
      chromeLayout,
      hasExplicitHeight,
    );
  }
  return compileQuantitative(
    tilemapSpec,
    options,
    theme,
    chrome,
    fullArea,
    isDarkMode,
    watermark,
    chromeLayout,
    hasExplicitHeight,
    (spec.palette === undefined
      ? theme.colors.sequential[theme.colors.defaultSequential]
      : resolveThemeScheme(tilemapSpec.palette, theme)) ?? SEQUENTIAL_PALETTES.blue,
    scope,
  );
}

// ---------------------------------------------------------------------------
// Quantitative mode (opacity-based sequential coloring)
// ---------------------------------------------------------------------------

function compileQuantitative(
  tilemapSpec: NormalizedTileMapSpec,
  options: CompileOptions,
  theme: ResolvedTheme,
  chrome: ReturnType<typeof computeChrome>,
  fullArea: { x: number; y: number; width: number; height: number },
  isDarkMode: boolean | undefined,
  watermark: boolean,
  chromeLayout: 'subtract' | 'grow' | 'notes',
  hasExplicitHeight: boolean,
  paletteStops: string[],
  scope?: TileMapPlaybackScope,
): TileMapLayout {
  const stateField = tilemapSpec.encoding.state.field;
  const valueField = tilemapSpec.encoding.value.field;

  const stateValueMap = new Map<string, number>();
  for (const row of tilemapSpec.data) {
    const stateCode = String(row[stateField]);
    const value = finiteNumber(row[valueField]);
    if (STATE_CODE_SET.has(stateCode) && value !== undefined) {
      stateValueMap.set(stateCode, value);
    }
  }

  // A playback run scales over every period's values, so the ramp never moves mid-run.
  const values = scope?.valueRows
    ? scope.valueRows.flatMap((row) => finiteNumber(row[valueField]) ?? [])
    : Array.from(stateValueMap.values());
  const min = values.length > 0 ? Math.min(...values) : 0;
  const max = values.length > 0 ? Math.max(...values) : 100;

  const baseColor = isDarkMode ? paletteStops[0] : paletteStops[paletteStops.length - 1];
  // Floor the low end high enough that the lightest tile is still a value and
  // not an empty cell. Dark mode needs more of it: a 15%-alpha tile on near
  // black is invisible where the same alpha on white is merely pale.
  const opacityRange: [number, number] = isDarkMode ? [0.3, 1] : [0.25, 1];
  const opacityScale = scaleLinear<number>().domain([min, max]).range(opacityRange).clamp(true);

  const showLegend = tilemapSpec.legend?.show !== false;
  // 10px and square-cornered: a 6px pill reads as a UI control, a 10px bar with
  // square ends reads as a color scale (the Datawrapper/FT map-key convention).
  const legendBarHeight = 10;
  const legendLabelGap = 6;
  const legendTotalHeight = showLegend ? legendBarHeight + legendLabelGap + 14 : 0;

  const legendGap = showLegend ? 8 : 0;
  const tileAreaHeight = fullArea.height - legendTotalHeight - legendGap;
  const tilePositions = computeTilePositions(fullArea.width, tileAreaHeight, 5);

  const tileGridOffsetX = fullArea.x + (fullArea.width - tilePositions.gridWidth) / 2;
  const { tileGridOffsetY, contentBottom } = placeGridBlock(
    fullArea,
    tilePositions.gridHeight + legendGap + legendTotalHeight,
    hasExplicitHeight,
  );
  const legendX = tileGridOffsetX;
  const legendY = tileGridOffsetY + tilePositions.gridHeight + legendGap;
  const legendWidth = tilePositions.gridWidth;

  // Encoding-level format (v8 canonical) wins over deprecated top-level valueFormat
  const formatter = resolveFieldFormatter({
    surfaceFormat: tilemapSpec.encoding.value.format ?? tilemapSpec.valueFormat,
    context: { ...computeFieldFormatContext(values), locale: theme.locale },
  });
  // The theme's own neutrals, so a warm or cool theme gets matching empty cells.
  const neutralFill = isDarkMode ? theme.colors.neutral[800] : theme.colors.neutral[100];
  const neutralStroke = isDarkMode ? theme.colors.neutral[600] : theme.colors.neutral[300];

  const tileAt = (stateCode: string, value: number | null): TileMapTileMark => {
    const hasData = value !== null;
    return buildTileMark({
      stateCode,
      pos: tilePositions.positions.get(stateCode) ?? { x: 0, y: 0 },
      tileSize: tilePositions.tileSize,
      gridOffsetX: tileGridOffsetX,
      gridOffsetY: tileGridOffsetY,
      fill: hasData ? baseColor : neutralFill,
      fillOpacity: hasData ? opacityScale(value) : 1,
      stroke: hasData ? 'none' : neutralStroke,
      value,
      formattedValue: hasData ? formatter(value) : '–',
      hasData,
      theme,
      isDarkMode: !!isDarkMode,
    });
  };
  const tiles: TileMapTileMark[] = [];
  for (const { state: stateCode } of US_STATE_TILES) {
    if (!tilePositions.positions.has(stateCode)) continue;
    tiles.push(tileAt(stateCode, stateValueMap.get(stateCode) ?? null));
  }
  scope?.capture?.({ tileAt });

  assignAnimationIndices(tiles);

  let gradientLegend: GradientLegendLayout | null = null;
  if (showLegend) {
    const numStops = 5;
    const gradientColorStops: GradientColorStop[] = Array.from({ length: numStops }, (_, i) => {
      const t = i / (numStops - 1);
      const o = opacityRange[0] + t * (opacityRange[1] - opacityRange[0]);
      return { offset: t, color: baseColor, opacity: o };
    });

    // "No data" is its own class, keyed beside the ramp rather than at its low
    // end -- and only when the grid actually has empty tiles.
    const hasEmptyTiles = scope?.noDataEver || tiles.some((t) => !t.hasData);
    const noDataLabel = 'No data';
    const noDataLabelWidth = estimateTextWidth(noDataLabel, 11);
    const noDataBlockWidth = hasEmptyTiles
      ? NO_DATA_BAR_GAP + legendBarHeight + NO_DATA_LABEL_GAP + noDataLabelWidth
      : 0;
    const barWidth = Math.max(0, legendWidth - noDataBlockWidth);
    const noDataX = legendX + barWidth + NO_DATA_BAR_GAP;

    gradientLegend = {
      type: 'gradient',
      position: 'bottom',
      bounds: { x: legendX, y: legendY, width: barWidth, height: legendBarHeight },
      labelStyle: {
        fontFamily: theme.fonts.family,
        fontSize: 11,
        fontWeight: 400,
        fill: theme.colors.text,
        lineHeight: 1.2,
      },
      colorStops: gradientColorStops,
      minLabel: formatter(min),
      maxLabel: formatter(max),
      noData:
        hasEmptyTiles && barWidth > 0
          ? {
              x: noDataX,
              y: legendY,
              size: legendBarHeight,
              fill: neutralFill,
              label: noDataLabel,
              labelX: noDataX + legendBarHeight + NO_DATA_LABEL_GAP,
              labelY: legendY + legendBarHeight,
            }
          : undefined,
    };
  }

  const tooltipDescriptors = buildTooltips(tiles);
  const englishFormatter = resolveFieldFormatter({
    surfaceFormat: tilemapSpec.encoding.value.format ?? tilemapSpec.valueFormat,
    values,
  });
  const a11y = {
    altText: `Tile map of US states showing values from ${englishFormatter(min)} to ${englishFormatter(max)}`,
    dataTableFallback: tiles.map((t) => [t.stateCode, t.formattedValue]),
    role: 'img',
    keyboardNavigable: tiles.length > 0,
  };

  const resolvedAnimation: ResolvedAnimation | undefined = resolveAnimation(tilemapSpec.animation);
  // fullArea.x is the (possibly compact-reduced) padding chosen in compileTileMap;
  // reuse it so contentHeight matches the drawing area exactly.
  const padding = fullArea.x;
  const contentHeight = growContentHeight(
    contentBottom + chrome.bottomHeight + padding,
    chromeLayout,
    options.height,
    chrome,
  );

  return {
    area: fullArea,
    chrome: {
      ...chrome,
      bottomAnchorY: contentBottom,
    },
    tiles,
    gradientLegend,
    categoricalLegend: null,
    tooltipDescriptors,
    a11y,
    theme,
    width: options.width,
    height: contentHeight,
    animation: resolvedAnimation,
    watermark,
    measureText:
      options.measureText ??
      ((text, fontSize) => ({ width: estimateTextWidth(text, fontSize), height: fontSize })),
  };
}

// ---------------------------------------------------------------------------
// Categorical mode (distinct fill colors per category)
// ---------------------------------------------------------------------------

function compileCategorical(
  tilemapSpec: NormalizedTileMapSpec,
  options: CompileOptions,
  theme: ResolvedTheme,
  chrome: ReturnType<typeof computeChrome>,
  fullArea: { x: number; y: number; width: number; height: number },
  isDarkMode: boolean | undefined,
  watermark: boolean,
  chromeLayout: 'subtract' | 'grow' | 'notes',
  hasExplicitHeight: boolean,
): TileMapLayout {
  const stateField = tilemapSpec.encoding.state.field;
  const colorField = tilemapSpec.encoding.color?.field ?? tilemapSpec.encoding.value.field;

  // Extract category per state
  const stateCategoryMap = new Map<string, string>();
  for (const row of tilemapSpec.data) {
    const stateCode = String(row[stateField]);
    const raw = row[colorField];
    if (STATE_CODE_SET.has(stateCode) && raw !== null && raw !== undefined) {
      stateCategoryMap.set(stateCode, String(raw));
    }
  }

  // Collect unique categories in data order
  const categories: string[] = [];
  const seen = new Set<string>();
  for (const row of tilemapSpec.data) {
    const raw = row[colorField];
    if (raw !== null && raw !== undefined) {
      const cat = String(raw);
      if (!seen.has(cat)) {
        seen.add(cat);
        categories.push(cat);
      }
    }
  }

  // Build category -> color mapping
  const categoryColors = new Map<string, string>();
  if (tilemapSpec.colors) {
    for (const cat of categories) {
      categoryColors.set(
        cat,
        tilemapSpec.colors[cat] ??
          CATEGORICAL_PALETTE[categoryColors.size % CATEGORICAL_PALETTE.length],
      );
    }
  } else {
    for (let i = 0; i < categories.length; i++) {
      categoryColors.set(categories[i], CATEGORICAL_PALETTE[i % CATEGORICAL_PALETTE.length]);
    }
  }

  const showLegend = tilemapSpec.legend?.show !== false;
  const legendLabelFontSize = 11;
  const legendRowHeight = LEGEND_SWATCH_SIZE + 6;
  const legendLabels = categories.map(formatCategoryLabel);

  // Estimate legend rows against the full width to reserve tile-area height.
  // The renderer wraps against the (narrower) grid width, so we recompute the
  // real row count below and use that for final placement — never under-reserve.
  const legendGap = showLegend ? 8 : 0;
  const estimatedRows = showLegend
    ? countLegendRows(legendLabels, fullArea.width, legendLabelFontSize)
    : 0;
  const tileAreaHeight = fullArea.height - legendRowHeight * estimatedRows - legendGap;
  const tilePositions = computeTilePositions(fullArea.width, tileAreaHeight, 5);

  const tileGridOffsetX = fullArea.x + (fullArea.width - tilePositions.gridWidth) / 2;
  const legendX = tileGridOffsetX;
  const legendWidth = tilePositions.gridWidth;

  // Reserve height for every wrapped row so a legend that spills onto a second
  // line (common on narrow mobile widths) doesn't collide with the source text.
  const legendRows = showLegend
    ? countLegendRows(legendLabels, legendWidth, legendLabelFontSize)
    : 0;
  const legendTotalHeight = showLegend ? legendRowHeight * legendRows : 0;

  const { tileGridOffsetY, contentBottom } = placeGridBlock(
    fullArea,
    tilePositions.gridHeight + legendGap + legendTotalHeight,
    hasExplicitHeight,
  );
  const legendY = tileGridOffsetY + tilePositions.gridHeight + legendGap;

  // The theme's own neutrals, so a warm or cool theme gets matching empty cells.
  const neutralFill = isDarkMode ? theme.colors.neutral[800] : theme.colors.neutral[100];
  const neutralStroke = isDarkMode ? theme.colors.neutral[600] : theme.colors.neutral[300];

  const tiles: TileMapTileMark[] = [];
  for (const { state: stateCode } of US_STATE_TILES) {
    const pos = tilePositions.positions.get(stateCode);
    if (!pos) continue;

    const hasData = stateCategoryMap.has(stateCode);
    const category = hasData ? stateCategoryMap.get(stateCode)! : null;
    const fill = hasData ? (categoryColors.get(category!) ?? neutralFill) : neutralFill;
    const stroke = hasData ? 'none' : neutralStroke;
    const formattedValue = category ? formatCategoryLabel(category) : '–';

    tiles.push(
      buildTileMark({
        stateCode,
        pos,
        tileSize: tilePositions.tileSize,
        gridOffsetX: tileGridOffsetX,
        gridOffsetY: tileGridOffsetY,
        fill,
        fillOpacity: 1,
        stroke,
        value: null,
        formattedValue,
        hasData,
        theme,
        isDarkMode: !!isDarkMode,
        category: hasData ? category : undefined,
        showValueLabels: false,
      }),
    );
  }

  assignAnimationIndices(tiles);

  let categoricalLegend: CategoricalLegendLayout | null = null;
  if (showLegend) {
    const labelStyle: TextStyle = {
      fontFamily: theme.fonts.family,
      fontSize: legendLabelFontSize,
      fontWeight: 400,
      fill: theme.colors.text,
      lineHeight: 1.2,
    };

    const entries: LegendEntry[] = categories.map((cat) => ({
      label: formatCategoryLabel(cat),
      color: categoryColors.get(cat)!,
      shape: 'square' as const,
    }));

    categoricalLegend = {
      type: 'categorical',
      position: 'bottom',
      bounds: { x: legendX, y: legendY, width: legendWidth, height: legendTotalHeight },
      labelStyle,
      entries,
      swatchSize: LEGEND_SWATCH_SIZE,
      swatchGap: LEGEND_SWATCH_GAP,
      entryGap: LEGEND_ENTRY_GAP,
      swatchChipFill: 'transparent',
    };
  }

  const tooltipDescriptors = buildTooltips(tiles, 'Category');
  const categoryList = categories.map(formatCategoryLabel).join(', ');
  const a11y = {
    altText: `Tile map of US states showing categories: ${categoryList}`,
    dataTableFallback: tiles.map((t) => [t.stateCode, t.formattedValue]),
    role: 'img',
    keyboardNavigable: tiles.length > 0,
  };

  const resolvedAnimation: ResolvedAnimation | undefined = resolveAnimation(tilemapSpec.animation);
  // fullArea.x is the (possibly compact-reduced) padding chosen in compileTileMap;
  // reuse it so contentHeight matches the drawing area exactly.
  const padding = fullArea.x;
  const contentHeight = growContentHeight(
    contentBottom + chrome.bottomHeight + padding,
    chromeLayout,
    options.height,
    chrome,
  );

  return {
    area: fullArea,
    chrome: {
      ...chrome,
      bottomAnchorY: contentBottom,
    },
    tiles,
    gradientLegend: null,
    categoricalLegend,
    tooltipDescriptors,
    a11y,
    theme,
    width: options.width,
    height: contentHeight,
    animation: resolvedAnimation,
    watermark,
    measureText:
      options.measureText ??
      ((text, fontSize) => ({ width: estimateTextWidth(text, fontSize), height: fontSize })),
  };
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

interface TileMarkOptions {
  stateCode: string;
  pos: { x: number; y: number };
  tileSize: number;
  gridOffsetX: number;
  gridOffsetY: number;
  fill: string;
  fillOpacity: number;
  stroke: string;
  value: number | null;
  formattedValue: string;
  hasData: boolean;
  theme: ResolvedTheme;
  isDarkMode: boolean;
  category?: string | null;
  showValueLabels?: boolean;
}

function buildTileMark(opts: TileMarkOptions): TileMapTileMark {
  const {
    stateCode,
    pos,
    tileSize,
    gridOffsetX,
    gridOffsetY,
    fill,
    fillOpacity,
    stroke,
    value,
    formattedValue,
    hasData,
    theme,
    isDarkMode,
    category,
    showValueLabels = true,
  } = opts;
  const tileCenterX = gridOffsetX + pos.x + tileSize / 2;
  const tileTopY = gridOffsetY + pos.y;

  // The ink has to be picked from what the tile actually LOOKS like, not from
  // its base color: a deep blue drawn at 0.25 alpha on white is a pale blue, and
  // flipping to white text on the base color put white on near-white for every
  // low-value tile in the grid.
  const effectiveColor = hasData ? blendOnSurface(fill, fillOpacity, theme) : fill;
  const textColor = hasData ? pickLabelColor(effectiveColor, isDarkMode) : theme.colors.axis;
  const isLightText = textColor === '#ffffff';

  // A two-line layout (code over value) only fits once tiles are large enough;
  // below that we drop the value and center the code so nothing overflows.
  const showValue = showValueLabels && tileSize >= 24;

  // Scale the code font with the tile so a 2-char label always fits its box,
  // rather than snapping between two fixed sizes. A 2-char string is ~1.2x the
  // font size wide; capping font at ~0.5x tile width keeps it inside the tile
  // with margin, then clamp to a legible [6.5, 11] range.
  const codeFontSize = clamp(Math.round(tileSize * 0.5 * 10) / 10, 7, 12);
  const valueFontSize = clamp(Math.round(tileSize * 0.42 * 10) / 10, 6.5, 10);

  const labelStyle: TextStyle = {
    fontFamily: theme.fonts.family,
    fontSize: codeFontSize,
    // 600, not 700: at 8-12px a bold two-letter code on a colored tile turns
    // into a blob. The tracking in the renderer does the separating instead.
    fontWeight: theme.fonts.weights.semibold,
    fill: textColor,
    lineHeight: 1.2,
  };

  const valueLabelStyle: TextStyle = {
    fontFamily: theme.fonts.family,
    fontSize: valueFontSize,
    // 300 is a hinting-dependent weight that renders as 400 on most stacks and
    // as a ghost on the ones that have it. 450 is the honest secondary weight.
    fontWeight: 450,
    fill: isLightText ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.55)',
    lineHeight: 1.2,
    fontVariant: 'tabular-nums',
  };

  // Code sits in the upper third when paired with a value, otherwise centered.
  const codeCenterY = showValue ? tileTopY + tileSize * 0.28 : tileTopY + tileSize * 0.5;

  const valueLabel = showValue
    ? {
        text: formattedValue,
        x: tileCenterX,
        y: tileTopY + tileSize * 0.78,
        style: valueLabelStyle,
        visible: true,
      }
    : { text: '', x: 0, y: 0, style: valueLabelStyle, visible: false };

  // Keep corners visibly rounded-rectangular, never near-circular on small tiles.
  const cornerRadius = Math.min(TILE_CORNER_RADIUS, Math.round(tileSize * 0.1));

  const data: Record<string, unknown> = {
    state: stateCode,
    value,
    stateName: STATE_NAMES[stateCode] ?? stateCode,
  };
  if (category !== undefined) {
    data.category = category;
  }

  return {
    type: 'tile' as const,
    stateCode,
    x: gridOffsetX + pos.x,
    y: tileTopY,
    size: tileSize,
    fill,
    fillOpacity,
    stroke,
    strokeWidth: hasData ? TILE_STROKE_WIDTH : NO_DATA_STROKE_WIDTH,
    cornerRadius,
    value,
    formattedValue,
    hasData,
    label: {
      text: stateCode,
      x: tileCenterX,
      y: codeCenterY,
      style: labelStyle,
      visible: true,
    },
    valueLabel,
    data,
    aria: {
      role: 'img',
      label: `${STATE_NAMES[stateCode] ?? stateCode}: ${formattedValue}`,
    },
    animationIndex: 0,
  };
}

function assignAnimationIndices(tiles: TileMapTileMark[]): void {
  const indices = Array.from({ length: tiles.length }, (_, i) => i);
  let seed = 42;
  for (let i = indices.length - 1; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const j = seed % (i + 1);
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  for (let i = 0; i < tiles.length; i++) {
    tiles[i].animationIndex = indices[i];
  }
}

function buildTooltips(
  tiles: TileMapTileMark[],
  fieldLabel = 'Value',
): Map<string, TooltipContent> {
  const tooltipDescriptors = new Map<string, TooltipContent>();
  for (const tile of tiles) {
    const fields: TooltipField[] = [{ label: fieldLabel, value: tile.formattedValue }];
    tooltipDescriptors.set(tile.stateCode, {
      title: STATE_NAMES[tile.stateCode] ?? tile.stateCode,
      fields,
    });
  }
  return tooltipDescriptors;
}

function formatCategoryLabel(category: string): string {
  return category.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Count how many rows a horizontal categorical legend wraps into for a given
 * available width. Mirrors the wrap logic in the legend renderer so the compiler
 * can reserve enough vertical space and avoid the legend overlapping the source
 * line on narrow (mobile) containers.
 */
function countLegendRows(labels: string[], availableWidth: number, fontSize: number): number {
  if (labels.length === 0) return 0;
  let rows = 1;
  let offsetX = 0;
  for (let i = 0; i < labels.length; i++) {
    const labelWidth = estimateTextWidth(labels[i], fontSize);
    const entryWidth = LEGEND_SWATCH_SIZE + LEGEND_SWATCH_GAP + labelWidth + LEGEND_ENTRY_GAP;
    if (i > 0 && offsetX + entryWidth > availableWidth) {
      rows++;
      offsetX = entryWidth;
    } else {
      offsetX += entryWidth;
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Empty layout fallback
// ---------------------------------------------------------------------------

function emptyLayout(
  chrome: ReturnType<typeof computeChrome>,
  theme: ResolvedTheme,
  options: CompileOptions,
  watermark: boolean,
): TileMapLayout {
  return {
    area: { x: 0, y: 0, width: 0, height: 0 },
    chrome,
    tiles: [],
    gradientLegend: {
      type: 'gradient',
      position: 'bottom',
      bounds: { x: 0, y: 0, width: 0, height: 0 },
      labelStyle: {
        fontFamily: theme.fonts.family,
        fontSize: 11,
        fontWeight: 400,
        fill: theme.colors.text,
        lineHeight: 1.2,
      },
      colorStops: [],
      minLabel: '0',
      maxLabel: '0',
    },
    categoricalLegend: null,
    tooltipDescriptors: new Map(),
    a11y: {
      altText: 'Empty tile map',
      dataTableFallback: [],
      role: 'img',
      keyboardNavigable: false,
    },
    theme,
    width: options.width,
    height: options.height,
    watermark,
    animation: undefined,
    measureText:
      options.measureText ??
      ((text, fontSize) => ({ width: estimateTextWidth(text, fontSize), height: fontSize })),
  };
}

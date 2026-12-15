/**
 * @opendata-ai/openchart-core
 *
 * Core types, theme engine, color system, accessibility, and locale utilities
 * for the openchart library.
 *
 * This package has no DOM dependencies and runs in any JavaScript environment.
 */

// ---------------------------------------------------------------------------
// Type system (specs, layouts, marks, encoding, theme types)
// ---------------------------------------------------------------------------

export type { EditTransactionResult } from './helpers/edit-transactions';
export { applyEditTransaction } from './helpers/edit-transactions';
export { encodePointerToken, jsonPointer } from './helpers/json-pointer';
export * from './types/index';
export type { TimeTickInterval, TimeTickStep } from './types/spec';

// ---------------------------------------------------------------------------
// Colors: palette collections, contrast utilities, color-blindness simulation
//
// Individual named palettes (SEQUENTIAL_BLUE, DIVERGING_RED_BLUE, etc.) are
// available via the SEQUENTIAL_PALETTES and DIVERGING_PALETTES collections.
// ---------------------------------------------------------------------------

export type {
  CategoricalPalette,
  ColorBlindnessType,
  DivergingPalette,
  NeutralRamp,
  SequentialPalette,
} from './colors/index';
export {
  ACHROMATIC_RAMP,
  CATEGORICAL_EXTENDED_PALETTE,
  CATEGORICAL_FILL_PALETTE,
  CATEGORICAL_FILL_PALETTE_DARK,
  CATEGORICAL_PALETTE,
  CATEGORICAL_PALETTE_DARK,
  canonicalSchemeName,
  checkPaletteDistinguishability,
  contrastRatio,
  DIVERGING_PALETTES,
  deriveNeutralRamp,
  findAccessibleColor,
  isOpaqueColor,
  meetsAA,
  pickLabelColor,
  resolveSchemeName,
  SEQUENTIAL_PALETTES,
  SUPPORTED_SCHEME_NAMES,
  simulateColorBlindness,
} from './colors/index';

// ---------------------------------------------------------------------------
// Theme: defaults, resolution, dark-mode adaptation
// ---------------------------------------------------------------------------

export {
  adaptColorForDarkMode,
  adaptForLightLineStroke,
  adaptTheme,
  broadsheet,
  clarity,
  DEFAULT_THEME,
  essay,
  legacyEditorial,
  mergeThemeConfig,
  resolveTheme,
  terminal,
  wire,
} from './theme/index';

// ---------------------------------------------------------------------------
// Layout: text measurement, chrome computation
// ---------------------------------------------------------------------------

export { isSafeLink } from './layout/chrome';
export {
  BRAND_FONT_SIZE,
  BRAND_MIN_WIDTH,
  BRAND_RESERVE_WIDTH,
  COMPACT_WIDTH,
  computeChrome,
  computeNoteBandHeight,
  estimateTextWidth,
  FOOTNOTE_LINE_HEIGHT,
  heuristicMeasure,
  resolveMeasurer,
  textAscent,
  wrapText,
} from './layout/index';
export { isSafeLogoSource } from './layout/logo-source';

// ---------------------------------------------------------------------------
// Responsive: breakpoints and layout strategies
// ---------------------------------------------------------------------------

export type {
  AnnotationPosition,
  AxisLabelDensity,
  Breakpoint,
  ChromeEconomy,
  ChromeMode,
  HeightClass,
  LabelMode,
  LayoutStrategy,
  LegendPosition,
  XAxisExtentInput,
} from './responsive/index';
export {
  AXIS_TITLE_GAP,
  AXIS_TITLE_OFFSET_COMPACT,
  AXIS_TITLE_OFFSET_DEFAULT,
  AXIS_TITLE_TRAILING_PAD,
  axisTitleOffset,
  BREAKPOINT_COMPACT_MAX,
  BREAKPOINT_MEDIUM_MAX,
  COMPACT_MAX_X_TICKS,
  computeXAxisExtentFromLabels,
  getAxisTitleOffset,
  getBreakpoint,
  getHeightClass,
  getLayoutStrategy,
  HEIGHT_CRAMPED_MAX,
  HEIGHT_MINIMAL_MAX,
  HEIGHT_NO_GRID_MAX,
  HEIGHT_SHORT_MAX,
  HPAD_COMPACT_FRACTION,
  HPAD_COMPACT_MIN,
  INLINE_Y_TICK_OFFSET,
  LABEL_GAP_COMPACT,
  LABEL_GAP_DEFAULT,
  MAX_LEFT_LABEL_FRACTION_COMPACT,
  MAX_LEFT_LABEL_FRACTION_DEFAULT,
  MAX_LEFT_LABEL_FRACTION_MEDIUM,
  MAX_LEFT_LABEL_FRACTION_MEDIUM_MAX,
  maxRotatedLabelWidth,
  NARROW_VIEWPORT_MAX,
  resolveChromeEconomy,
  TICK_LABEL_OFFSET,
  TICK_LINE_HEIGHT_FACTOR,
  TOP_PAD_EXTRA_NARROW,
  truncateRotatedLabel,
  truncateToWidth,
  X_AXIS_BAND_HEIGHT,
  X_AXIS_ROTATED_EXTENT_CAP,
  X_AXIS_TITLE_BAND,
  X_AXIS_TITLE_BAND_ROTATED,
} from './responsive/index';

// ---------------------------------------------------------------------------
// Labels: collision detection and resolution
// ---------------------------------------------------------------------------

export type {
  LabelCandidate,
  LabelPriority,
  OffsetStrategy,
} from './labels/index';
export {
  computeLabelBounds,
  detectCollision,
  EXTENDED_OFFSET_STRATEGIES,
  OFFSET_STRATEGIES,
  overlapArea,
  resolveCollisions,
} from './labels/index';

// ---------------------------------------------------------------------------
// Locale: number and date formatting
// ---------------------------------------------------------------------------

export type { DateGranularity, FieldFormatContext, NumberFormatter } from './locale/index';
export {
  abbreviateNumber,
  buildCompactStepFormatter,
  buildD3Formatter,
  buildTemporalFormatter,
  computeFieldFormatContext,
  defaultNumberFormatter,
  formatCurrency,
  formatDate,
  formatNumber,
  formatOrdinal,
  formatPercent,
  formatRawNumber,
  isYearContext,
  resolveNumberFormatter,
} from './locale/index';
export type { SupportedLocale } from './locale/supported';
export { isSupportedLocale, matchLocale, SUPPORTED_LOCALES } from './locale/supported';

// ---------------------------------------------------------------------------
// Accessibility: alt text and ARIA label generation
// ---------------------------------------------------------------------------

export {
  generateAltText,
  generateAriaLabels,
  generateDataTable,
  MAX_SR_TABLE_ROWS,
} from './accessibility/index';

// ---------------------------------------------------------------------------
// Helpers: spec construction builders
// ---------------------------------------------------------------------------

export type {
  ChartBuilderOptions,
  FieldRef,
  TableBuilderOptions,
  TileMapBuilderOptions,
} from './helpers/spec-builders';
export {
  areaChart,
  barChart,
  columnChart,
  dataTable,
  donutChart,
  dotChart,
  inferFieldType,
  lineChart,
  pieChart,
  scatterChart,
  tileMap,
} from './helpers/spec-builders';

// ---------------------------------------------------------------------------
// Helpers: deep-merge for spec patches (used by vanilla/story)
// ---------------------------------------------------------------------------

export { deepMergeSpec } from './helpers/deep-merge';

// ---------------------------------------------------------------------------
// CSS token definitions (single source of truth for tokens.css / dark.css)
// ---------------------------------------------------------------------------

export { annotationSource } from './helpers/annotation-source';
export type {
  DelayAnchor,
  DelayRule,
  DurationRule,
  EntranceEndContext,
  EntranceRole,
  EntranceRoleDef,
  EntranceRoleExtent,
  EntranceRoleRow,
  EntranceTiming,
  EntranceTimingContext,
  KeyframeDef,
  KeyframeName,
  KeyframeProperty,
  KeyframeStop,
  KeyframeValue,
  RoleTiming,
  StaggerRule,
  UpdateTimeline,
} from './motion/choreography';
export {
  anchorMs,
  ENTRANCE_ROLES,
  EXIT_CURVE,
  EXIT_FADE_MS,
  entranceAnchorVars,
  entranceEndMs,
  entranceRole,
  entranceTiming,
  evalKeyframes,
  evalRoleEase,
  FADE_CURVE,
  invertRoleEase,
  KEYFRAMES,
  keyframeProperties,
  keyframeValueToCSS,
  LINE_POINT_CASCADE_MS,
  progressTimeMs,
  roleBaseDuration,
  roleVars,
  UPDATE_ENTER_START,
  updateTimeline,
} from './motion/choreography';
export type { CurveInput, CurveName, CurveStop, MonotoneCurveName } from './motion/curves';
export {
  CURVE_NAMES,
  curveStops,
  curveToCSSLinear,
  evalCubicBezier,
  evalCurve,
  evalValueCurve,
  invertCurve,
  isMonotoneCurve,
} from './motion/curves';
export type { MotionPhase, MotionSample } from './motion/sample';
export {
  FLUID_SPRING,
  MAX_SPRING_DURATION,
  MOTION_REST_THRESHOLD,
  motionCSS,
  sampleMotion,
  springDuration,
} from './motion/sample';
export { sequenceAt, sequenceSchedule } from './motion/sequence';
export type { MapSweepTiming } from './motion/stagger';
export {
  CELL_SWEEP_BUDGET_MS,
  clampStaggerDelay,
  MAP_FEATURE_MAX_DURATION_MS,
  MAP_POINT_STAGGER_FALLBACK_MS,
  MAP_SWEEP_BUDGET_MS,
  MAX_TOTAL_STAGGER_MS,
  mapFeatureDuration,
  mapSweepTiming,
  shuffledSweepDelays,
  tilemapTileDelays,
} from './motion/stagger';
export type { CssTokenDef } from './styles/token-definitions';
export { CSS_TOKEN_ROOT_SELECTORS, CSS_TOKENS, cssTokenDefault } from './styles/token-definitions';

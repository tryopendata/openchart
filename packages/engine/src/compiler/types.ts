/**
 * Internal engine types for the compilation pipeline.
 *
 * NormalizedSpec is the engine's internal representation where all optionals
 * have been filled with defaults. It's intentionally NOT in the core package
 * since it's an engine implementation detail, not a public contract.
 */

import type {
  AggregateOp,
  AnimationSpec,
  Annotation,
  AxisConfig,
  ChromeText,
  ColumnConfig,
  DataRow,
  Display,
  Encoding,
  FieldType,
  GraphAnimationSpec,
  GraphEncoding,
  GraphInteractionConfig,
  GraphLayoutConfig,
  GraphSpec,
  LabelConfig,
  LegendConfig,
  MarkDef,
  MarkType,
  NodeOverride,
  ScaleConfig,
  SortState,
  TableDensity,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import type { NormalizedBarListSpec } from '../barlist/types';
import type { NormalizedGeoMapSpec } from '../geo/types';
import type { NormalizedRaceSpec } from '../race/types';
import type { NormalizedSankeySpec } from '../sankey/types';
import type { NormalizedTileMapSpec } from '../tilemap/types';

// ---------------------------------------------------------------------------
// NormalizedChrome: all fields are ChromeText objects (not plain strings)
// ---------------------------------------------------------------------------

/** Chrome with all string values normalized to ChromeText objects. */
export interface NormalizedChrome {
  /** Authored theme-logo visibility override. */
  logo?: boolean;
  eyebrow?: ChromeText;
  title?: ChromeText;
  subtitle?: ChromeText;
  source?: ChromeText;
  byline?: ChromeText;
  footer?: ChromeText;
  brand?: ChromeText;
}

// ---------------------------------------------------------------------------
// NormalizedEncoding: all encoding channels have their type filled in
// ---------------------------------------------------------------------------

/** An encoding channel with a guaranteed type (inferred if not provided). */
export interface NormalizedEncodingChannel {
  field: string;
  type: FieldType;
  aggregate?: AggregateOp;
  axis?: AxisConfig;
  scale?: ScaleConfig;
}

// ---------------------------------------------------------------------------
// NormalizedSpec types
// ---------------------------------------------------------------------------

/**
 * Tracks which top-level fields the user explicitly set in their input spec.
 *
 * Built from the raw expandedSpec (post-breakpoint-merge, pre-normalize) so
 * that "user wrote chrome.title" vs "user wrote nothing" is distinguishable
 * after normalization fills in defaults.
 *
 * Used by sparkline display mode to decide whether to suppress chrome/axes/
 * legend/etc. by default vs. respecting an explicit user opt-in.
 */
export interface UserExplicit {
  /** True if user wrote `chrome` (any non-empty chrome). */
  chrome: boolean;
  /** True if user wrote `legend`. */
  legend: boolean;
  /** True if user wrote `endpointLabels`. */
  endpointLabels: boolean;
  /** True if user wrote `encoding.x.axis`. */
  xAxis: boolean;
  /** True if user wrote `encoding.y.axis`. */
  yAxis: boolean;
  /** True if user wrote `labels`. */
  labels: boolean;
  /** True if user wrote `animation`. */
  animation: boolean;
  /** True if user wrote `watermark`. */
  watermark: boolean;
  /** True if user wrote `crosshair`. */
  crosshair: boolean;
}

/** Internal renderer configuration: sugar can change the mark type while
 * retaining visual options. Keep this wide shape outside the authored contract. */
type UnionKeys<T> = T extends unknown ? keyof T : never;
type UnionValue<T, K extends PropertyKey> = T extends unknown
  ? K extends keyof T
    ? T[K]
    : never
  : never;
export type NormalizedMarkDef = { type: MarkType } & {
  [K in Exclude<UnionKeys<MarkDef>, 'type'>]?: UnionValue<MarkDef, K>;
};

/** A ChartSpec with all optional fields filled with sensible defaults. */
export interface NormalizedChartSpec {
  /** Resolved mark type string (extracted from spec.mark). */
  markType: MarkType;
  /** Original authored mark before histogram/density sugar. */
  sourceMarkType?: MarkType;
  /** Compile-local mark warnings, emitted once after geometry computation. */
  markWarnings?: string[];
  frame?: import('@opendata-ai/openchart-core').FrameConfig;
  /** Resolved mark definition with defaults filled in. */
  markDef: NormalizedMarkDef;
  data: DataRow[];
  /** @internal Compile-local stack reuse; never authored or emitted in a layout. */
  areaStackCache?: import('../data/area-stack').AreaStackCache;
  /**
   * @internal Grain of a temporal axis whose domain is shared with rows this spec doesn't hold.
   * A key present with no value means the shared rows have no common grain.
   */
  temporalGrains?: {
    x?: import('../layout/temporal-grain').TemporalGrain;
    y?: import('../layout/temporal-grain').TemporalGrain;
  };
  /** @internal Every row of the figure, set once in preparation. `data` later narrows to visible rows or one panel. Read it through `formatValues`. */
  formatData?: DataRow[];
  encoding: Encoding;
  chrome: NormalizedChrome;
  /**
   * How chrome height interacts with the height budget. `'grow'` treats the
   * container height as the plot budget and grows the SVG by the chrome height;
   * `'subtract'` (default) shrinks the plot to fit chrome. Carried through from
   * the spec so the layout pipeline can honor it.
   */
  chromeLayout: 'subtract' | 'grow' | 'notes';
  /** Optional KPI metric cells, passed through unchanged. */
  metrics?: import('@opendata-ai/openchart-core').Metric[];
  /**
   * Searchable series highlight config. Present only when `seriesSearch` is
   * enabled AND the spec has a categorical color encoding to search over.
   */
  seriesSearch?: import('@opendata-ai/openchart-core').SeriesSearchConfig;
  /** Resolved "you draw it" config with defaults filled in. Present only when `youDrawIt` is enabled. */
  youDrawIt?: import('@opendata-ai/openchart-core').YouDrawItConfig;
  annotations: Annotation[];
  /** Normalized label configuration with defaults applied. density, format, and prefix are always set; offsets and color stay optional. */
  labels: Required<Pick<LabelConfig, 'density' | 'format' | 'prefix'>> &
    Pick<
      LabelConfig,
      'color' | 'fontSize' | 'suffix' | 'placement' | 'content' | 'highlightedOnly'
    >;
  /** Legend configuration (position override). */
  legend?: LegendConfig;
  /** Right-side endpoint labels column config (multi-series line/area only). */
  endpointLabels?: boolean | import('@opendata-ai/openchart-core').EndpointLabelsConfig;
  responsive: boolean;
  /** Whether auto-thinning of annotations at narrow widths is enabled. Resolved from `responsive.autoThin`. */
  autoThin: boolean;
  compactAnnotationLimit?: number | null;
  theme: ThemeConfig;
  /** Authored formatting locale, resolved at compilation. */
  locale?: string;
  /** Whether the OpenChart watermark is enabled. */
  watermark: boolean;
  /** Series names to hide from rendering. */
  hiddenSeries: string[];
  /** Per-series visual style overrides. */
  seriesStyles: Record<string, import('@opendata-ai/openchart-core').SeriesStyle>;
  /** Author accessibility overrides (alt-text description, aria-hidden opt-out). */
  a11y?: import('@opendata-ai/openchart-core').A11yConfig;
  /** Display mode controlling chrome/axes/legend stripping. Defaults to `'full'`. */
  display: Display;
  /** Resolve configuration for independent/shared scales in faceted charts. */
  resolve?: import('@opendata-ai/openchart-core').ResolveConfig;
  /**
   * Which top-level fields the user explicitly set. Populated by compileChart
   * from the raw expanded spec before normalization. NormalizeChartSpec runs
   * with a default-empty descriptor; compileChart overwrites it post-normalize.
   */
  userExplicit: UserExplicit;
  /**
   * Series values to visually emphasize. Non-highlighted series are muted to
   * a neutral gray. Normalized from `encoding.color.highlight` (always an
   * array; empty when no highlight is active).
   */
  highlight: string[];
}

/** A TableSpec with all optional fields filled with sensible defaults. */
export interface NormalizedTableSpec {
  type: 'table';
  data: DataRow[];
  columns: ColumnConfig[];
  rowKey?: string;
  a11y?: import('@opendata-ai/openchart-core').A11yDescriptionConfig;
  chrome: NormalizedChrome;
  theme: ThemeConfig;
  /** Authored formatting locale, resolved at compilation. */
  locale?: string;
  watermark: boolean;
  search: boolean;
  pagination: boolean | { pageSize: number };
  stickyFirstColumn: boolean;
  density: TableDensity;
  striped: boolean;
  sort?: SortState;
  totalRow?: { label: string };
  /** Mirrors `density === 'condensed'` for back-compat. */
  responsive: boolean;
  animation?: AnimationSpec;
}

/** A GraphSpec with all optional fields filled with sensible defaults. */
export interface NormalizedGraphSpec {
  type: 'graph';
  nodes: GraphSpec['nodes'];
  edges: GraphSpec['edges'];
  encoding: GraphEncoding;
  layout: GraphLayoutConfig;
  nodeOverrides?: Record<string, NodeOverride>;
  /** Seed node, always in object form (the string shorthand is expanded). */
  seedNode?: { id: string; style?: NodeOverride };
  chrome: NormalizedChrome;
  annotations: Annotation[];
  theme: ThemeConfig;
  /** Authored formatting locale, resolved at compilation. */
  locale?: string;
  watermark: boolean;
  animation?: GraphAnimationSpec;
  interaction?: GraphInteractionConfig;
  legend?: boolean | { interactive?: boolean; counts?: boolean };
  /** Requested render dimensionality. Validated (and gated) in compileGraph. */
  dimensions?: 2 | 3;
}

/** Discriminated union of all normalized spec types. */
export type NormalizedSpec =
  | NormalizedChartSpec
  | NormalizedTableSpec
  | NormalizedGraphSpec
  | NormalizedSankeySpec
  | NormalizedTileMapSpec
  | NormalizedGeoMapSpec
  | NormalizedBarListSpec
  | NormalizedRaceSpec;

// ---------------------------------------------------------------------------
// Validation types
// ---------------------------------------------------------------------------

/** Machine-readable error code for programmatic handling. */
export type ValidationErrorCode =
  | 'MISSING_FIELD'
  | 'INVALID_TYPE'
  | 'INVALID_VALUE'
  | 'ENCODING_MISMATCH'
  | 'DATA_FIELD_MISSING'
  | 'EMPTY_DATA';

/** A single validation error with context. */
export interface ValidationError {
  /** Error message describing what's wrong. */
  message: string;
  /**
   * Root-relative RFC 6901 JSON Pointer to the problematic value, e.g.
   * `/encoding/x/field` or `/layer/1/data/0/value`. The root is `''`.
   */
  path: string;
  /** Machine-readable error code for programmatic handling. */
  code: ValidationErrorCode;
  /** Actionable suggestion for fixing the error. */
  suggestion: string;
}

/** Result of spec validation. */
export type ValidationResult =
  | { valid: true; spec: import('@opendata-ai/openchart-core').VizInput; errors: [] }
  | { valid: false; spec: null; errors: ValidationError[] };

/** Result of the compile pipeline (validate + normalize). */
export interface CompileResult {
  /** The normalized spec with all defaults applied. */
  spec: NormalizedSpec;
  /** Non-fatal warnings (e.g. type mismatches that were auto-corrected). */
  warnings: string[];
}

/**
 * Spec construction helpers: typed builder functions for common chart types.
 *
 * These builders reduce boilerplate when creating specs programmatically.
 * They accept field names as strings (simple case) or full EncodingChannel
 * objects (when you need to customize type, aggregate, axis, or scale).
 *
 * Type inference: when a string field name is provided, the builder samples
 * data values to infer the encoding type (quantitative, temporal, nominal).
 */

import type {
  AnimationSpec,
  Annotation,
  ChartSpec,
  Chrome,
  DataRow,
  Encoding,
  EncodingChannel,
  FieldType,
  LegendConfig,
  MarkDef,
  MarkType,
  TableDensity,
  TableSpec,
  ThemeConfig,
  TileMapEncoding,
  TileMapPalette,
  TileMapSpec,
  TrendlineConfig,
} from '../types/spec';
import type { ColumnConfig } from '../types/table';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A field reference: either a plain string (field name) or a full EncodingChannel. */
export type FieldRef = string | EncodingChannel;

/** Common options shared by all chart builder functions. */
export interface ChartBuilderOptions {
  /** Color encoding: field name or full channel config for series differentiation. */
  color?: FieldRef;
  /** Size encoding: field name or full channel config. */
  size?: FieldRef;
  /** Editorial chrome (title, subtitle, source, etc.). */
  chrome?: Chrome;
  /** Data annotations. */
  annotations?: Annotation[];
  /** Whether the chart adapts to container width. Defaults to true. */
  responsive?: boolean;
  /** Theme configuration overrides. */
  theme?: ThemeConfig;
}

/** Options for the dataTable builder. */
export interface TableBuilderOptions {
  /** Column definitions. Auto-generated from data keys if omitted. */
  columns?: ColumnConfig[];
  /** Field to use as a unique row identifier. */
  rowKey?: string;
  /** Editorial chrome. */
  chrome?: Chrome;
  /** Theme configuration overrides. */
  theme?: ThemeConfig;
  /** Enable client-side search/filter. */
  search?: boolean;
  /** Pagination configuration. */
  pagination?: boolean | { pageSize: number };
  /** Stick the first column during horizontal scroll. */
  stickyFirstColumn?: boolean;
  /** Row density. */
  density?: TableDensity;
  /** Whether the table adapts to container width. */
  responsive?: boolean;
}

// ---------------------------------------------------------------------------
// Type inference
// ---------------------------------------------------------------------------

/**
 * Date-shaped strings: ISO 8601 dates and date-times, month-name dates
 * ("Jan 2020", "March 3, 2020"), and slash dates. `Date` parsing alone is
 * engine-dependent and accepts labels such as "Product 1".
 */
const DATE_STRING_RES = [
  /^\d{4}-\d{2}(-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?)?$/,
  /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?( \d{1,2},?)? \d{4}$/i,
  /^(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}\/\d{1,2}\/\d{1,2})$/,
];

/**
 * Infer the encoding field type from data values.
 *
 * Samples up to 50 non-null own values. More than 80% numeric or temporal values
 * establish a type. Numeric strings (including ISO years) are quantitative.
 * Strings count as temporal only when date-shaped and parseable.
 */
export function inferFieldType(data: DataRow[], field: string): FieldType {
  let numericCount = 0;
  let dateCount = 0;
  let totalNonNull = 0;

  for (const row of data) {
    if (totalNonNull === 50) break;
    if (row == null || !Object.hasOwn(row, field)) continue;
    const value = row[field];
    if (value == null) continue;
    totalNonNull++;

    // Check numeric
    if (typeof value === 'number' && Number.isFinite(value)) {
      numericCount++;
      continue;
    }

    // Check date-like strings
    if (typeof value === 'string') {
      // Try as number first
      const num = Number(value);
      if (!Number.isNaN(num) && Number.isFinite(num) && value.trim() !== '') {
        numericCount++;
        continue;
      }

      // Try as date
      const date = new Date(value);
      if (DATE_STRING_RES.some((re) => re.test(value)) && !Number.isNaN(date.getTime())) {
        dateCount++;
        continue;
      }
    }

    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      dateCount++;
    }
  }

  if (totalNonNull === 0) return 'nominal';

  // If >80% of sampled values are dates, it's temporal
  if (dateCount / totalNonNull > 0.8) return 'temporal';
  // If >80% are numeric, it's quantitative
  if (numericCount / totalNonNull > 0.8) return 'quantitative';
  // Otherwise it's nominal
  return 'nominal';
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Resolve a FieldRef into a full EncodingChannel.
 * If the ref is a string, infer the type from data.
 */
function resolveField(ref: FieldRef, data: DataRow[]): EncodingChannel {
  if (typeof ref === 'string') {
    return { field: ref, type: inferFieldType(data, ref) };
  }
  return ref;
}

/** Build the encoding object from resolved channels. */
function buildEncoding(
  channels: { x?: EncodingChannel; y?: EncodingChannel },
  options?: ChartBuilderOptions,
  data?: DataRow[],
): Encoding {
  const encoding: Encoding = { ...channels };
  if (options?.color && data) {
    encoding.color = resolveField(options.color, data);
  }
  if (options?.size && data) {
    encoding.size = resolveField(options.size, data);
  }
  return encoding;
}

/** Build a ChartSpec from the resolved pieces. */
function buildChartSpec(
  mark: MarkType | MarkDef,
  data: DataRow[],
  encoding: Encoding,
  options?: ChartBuilderOptions,
): ChartSpec {
  // Cast needed because the generic discriminated union can't be constructed
  // from a runtime MarkType variable — the caller always pairs mark+encoding correctly.
  const spec = { mark, data, encoding } as ChartSpec;
  if (options?.chrome) spec.chrome = options.chrome;
  if (options?.annotations) spec.annotations = options.annotations;
  if (options?.responsive !== undefined) spec.responsive = options.responsive;
  if (options?.theme) spec.theme = options.theme;
  return spec;
}

// ---------------------------------------------------------------------------
// Builder functions
// ---------------------------------------------------------------------------

/**
 * Create a line chart spec.
 *
 * @param data - Array of data rows.
 * @param x - X-axis field (temporal, ordinal or quantitative).
 * @param y - Y-axis field (typically quantitative).
 * @param options - Optional color, size, chrome, annotations, theme, etc.
 */
export function lineChart(
  data: DataRow[],
  x: FieldRef,
  y: FieldRef,
  options?: ChartBuilderOptions,
): ChartSpec {
  const xChannel = resolveField(x, data);
  const yChannel = resolveField(y, data);
  const encoding = buildEncoding({ x: xChannel, y: yChannel }, options, data);
  return buildChartSpec('line', data, encoding, options);
}

/**
 * Create a bar chart spec (horizontal bars).
 *
 * Convention: category goes on y-axis, value on x-axis.
 * The `category` param maps to y, `value` maps to x.
 *
 * @param data - Array of data rows.
 * @param category - Category field (y-axis, nominal/ordinal).
 * @param value - Value field (x-axis, quantitative).
 * @param options - Optional color, size, chrome, annotations, theme, etc.
 */
export function barChart(
  data: DataRow[],
  category: FieldRef,
  value: FieldRef,
  options?: ChartBuilderOptions,
): ChartSpec {
  const categoryChannel = resolveField(category, data);
  const valueChannel = resolveField(value, data);

  // Bar charts: category on y, value on x
  const encoding = buildEncoding({ x: valueChannel, y: categoryChannel }, options, data);
  return buildChartSpec('bar', data, encoding, options);
}

/**
 * Create a column chart spec (vertical columns).
 *
 * @param data - Array of data rows.
 * @param x - X-axis field (category or temporal).
 * @param y - Y-axis field (quantitative value).
 * @param options - Optional color, size, chrome, annotations, theme, etc.
 */
export function columnChart(
  data: DataRow[],
  x: FieldRef,
  y: FieldRef,
  options?: ChartBuilderOptions,
): ChartSpec {
  const xChannel = resolveField(x, data);
  const yChannel = resolveField(y, data);
  const encoding = buildEncoding({ x: xChannel, y: yChannel }, options, data);
  return buildChartSpec({ type: 'bar' } as MarkDef, data, encoding, options);
}

/**
 * Create a pie chart spec.
 *
 * Convention: category maps to the color channel, value maps to theta.
 * Pie charts have no x-axis.
 *
 * @param data - Array of data rows.
 * @param category - Category field (color channel, nominal).
 * @param value - Value field (theta channel, quantitative).
 * @param options - Optional chrome, annotations, theme, etc.
 *                  Note: color option is ignored since category is used for color.
 */
export function pieChart(
  data: DataRow[],
  category: FieldRef,
  value: FieldRef,
  options?: ChartBuilderOptions,
): ChartSpec {
  const categoryChannel = resolveField(category, data);
  const valueChannel = resolveField(value, data);

  // Pie charts: value on theta (canonical in v8), category on color (no x-axis)
  const encoding: Encoding = {
    theta: valueChannel,
    color: categoryChannel,
  };
  if (options?.size && data) {
    encoding.size = resolveField(options.size, data);
  }

  return buildChartSpec('arc', data, encoding, options);
}

/**
 * Create an area chart spec.
 *
 * @param data - Array of data rows.
 * @param x - X-axis field (typically temporal or ordinal).
 * @param y - Y-axis field (typically quantitative).
 * @param options - Optional color, size, chrome, annotations, theme, etc.
 */
export function areaChart(
  data: DataRow[],
  x: FieldRef,
  y: FieldRef,
  options?: ChartBuilderOptions,
): ChartSpec {
  const xChannel = resolveField(x, data);
  const yChannel = resolveField(y, data);
  const encoding = buildEncoding({ x: xChannel, y: yChannel }, options, data);
  return buildChartSpec('area', data, encoding, options);
}

/**
 * Create a donut chart spec.
 *
 * Convention: category maps to the color channel, value maps to theta.
 * Donut charts have no x-axis.
 *
 * @param data - Array of data rows.
 * @param category - Category field (color channel, nominal).
 * @param value - Value field (theta channel, quantitative).
 * @param options - Optional chrome, annotations, theme, etc.
 *                  Note: color option is ignored since category is used for color.
 */
export function donutChart(
  data: DataRow[],
  category: FieldRef,
  value: FieldRef,
  options?: ChartBuilderOptions,
): ChartSpec {
  const categoryChannel = resolveField(category, data);
  const valueChannel = resolveField(value, data);

  const encoding: Encoding = {
    theta: valueChannel,
    color: categoryChannel,
  };
  if (options?.size && data) {
    encoding.size = resolveField(options.size, data);
  }

  return buildChartSpec({ type: 'arc', innerRadius: 40 } as MarkDef, data, encoding, options);
}

/**
 * Create a dot plot spec with a stem from zero to each dot.
 *
 * The spec uses `mark: 'circle'`. With a categorical color, a line connects the
 * dots in each category instead. To choose the drawing in your own spec, use
 * `mark: 'point'` for dots alone, such as a strip plot, or `mark: 'lollipop'`
 * for dots on stems.
 *
 * @param data - Array of data rows.
 * @param x - X-axis field (quantitative or temporal).
 * @param y - Y-axis field (nominal/categorical grouping).
 * @param options - Optional color, size, chrome, annotations, theme, etc.
 */
export function dotChart(
  data: DataRow[],
  x: FieldRef,
  y: FieldRef,
  options?: ChartBuilderOptions,
): ChartSpec {
  const xChannel = resolveField(x, data);
  const yChannel = resolveField(y, data);
  const encoding = buildEncoding({ x: xChannel, y: yChannel }, options, data);
  return buildChartSpec('circle', data, encoding, options);
}

/**
 * Create a scatter chart without a fit by default.
 * Set `trendline` to true or a style object to fit the rendered points in screen coordinates.
 *
 * @param data - Array of data rows.
 * @param x - X-axis field (quantitative).
 * @param y - Y-axis field (quantitative).
 * @param options - Optional color, size, chrome, annotations, theme, etc.
 */
export function scatterChart(
  data: DataRow[],
  x: FieldRef,
  y: FieldRef,
  options?: ChartBuilderOptions & { trendline?: boolean | TrendlineConfig },
): ChartSpec {
  const xChannel = resolveField(x, data);
  const yChannel = resolveField(y, data);
  const encoding = buildEncoding({ x: xChannel, y: yChannel }, options, data);
  const trendline = options?.trendline;
  const mark: MarkDef | 'point' = trendline === undefined ? 'point' : { type: 'point', trendline };
  return buildChartSpec(mark, data, encoding, options);
}

/**
 * Create a data table spec.
 *
 * If no columns are specified, auto-generates column configs from the
 * keys of the first data row.
 *
 * @param data - Array of data rows.
 * @param options - Column definitions, chrome, pagination, search, etc.
 */
export function dataTable(data: DataRow[], options?: TableBuilderOptions): TableSpec {
  // Auto-generate columns from data keys if not provided
  let columns = options?.columns;
  if (!columns && data.length > 0) {
    columns = Object.keys(data[0]).map((key): ColumnConfig => {
      // Infer alignment from data type
      const fieldType = inferFieldType(data, key);
      const align = fieldType === 'quantitative' ? ('right' as const) : ('left' as const);

      return {
        key,
        label: key,
        align,
      };
    });
  }

  const spec: TableSpec = {
    type: 'table',
    data,
    columns: columns ?? [],
  };

  if (options?.rowKey) spec.rowKey = options.rowKey;
  if (options?.chrome) spec.chrome = options.chrome;
  if (options?.theme) spec.theme = options.theme;
  if (options?.search !== undefined) spec.search = options.search;
  if (options?.pagination !== undefined) spec.pagination = options.pagination;
  if (options?.stickyFirstColumn !== undefined) spec.stickyFirstColumn = options.stickyFirstColumn;
  if (options?.density !== undefined) spec.density = options.density;
  if (options?.responsive !== undefined) spec.responsive = options.responsive;

  return spec;
}

// ---------------------------------------------------------------------------
// Tile map builder
// ---------------------------------------------------------------------------

/** Options for the tileMap convenience builder. */
export interface TileMapBuilderOptions {
  /** Encoding channels (required when data is DataRow[]). */
  encoding?: TileMapEncoding;
  /** Sequential color palette name (quantitative mode only). */
  palette?: TileMapPalette;
  /** Custom category-to-color mapping. Forces categorical mode. */
  colors?: Record<string, string>;
  /** Editorial chrome. */
  chrome?: Chrome;
  /** Legend display configuration. */
  legend?: LegendConfig;
  /** Theme overrides. */
  theme?: ThemeConfig;
  /** Whether to show the watermark. */
  watermark?: boolean;
  /** Animation configuration. */
  animation?: AnimationSpec;
  /** d3-format string for value formatting. */
  valueFormat?: string;
}

/**
 * Build a TileMapSpec from a state-to-value record or tabular data.
 *
 * @example Record map (simplest):
 * ```ts
 * tileMap({ CA: 4.4, TX: 17.6, NY: 4.5 })
 * ```
 *
 * @example Tabular data with encoding:
 * ```ts
 * tileMap(data, { encoding: { state: { field: 'code' }, value: { field: 'rate' } } })
 * ```
 */
export function tileMap(
  data: Record<string, number | string | null> | DataRow[],
  options?: TileMapBuilderOptions,
): TileMapSpec {
  return {
    type: 'tilemap' as const,
    data,
    ...(options?.encoding && { encoding: options.encoding }),
    ...(options?.palette && { palette: options.palette }),
    ...(options?.colors && { colors: options.colors }),
    ...(options?.chrome && { chrome: options.chrome }),
    ...(options?.legend && { legend: options.legend }),
    ...(options?.theme && { theme: options.theme }),
    ...(options?.watermark !== undefined && { watermark: options.watermark }),
    ...(options?.animation && { animation: options.animation }),
    ...(options?.valueFormat && { valueFormat: options.valueFormat }),
  };
}

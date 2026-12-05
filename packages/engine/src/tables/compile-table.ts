import { localeWarnings } from '../compiler/validation/locale';
/**
 * Table compilation pipeline.
 *
 * Takes a NormalizedTableSpec and produces a fully resolved TableLayout:
 *   resolve columns -> build search index -> sort data -> filter by search ->
 *   paginate -> format visible cells -> apply visual enhancements -> return
 */

import type {
  CellStyle,
  ColumnConfig,
  CompileTableOptions,
  FieldFormatContext,
  PaginationState,
  ResolvedColumn,
  ResolvedTheme,
  SortState,
  TableCell,
  TableDensity,
  TableLayout,
  TableRow,
  TableTotalRow,
} from '@opendata-ai/openchart-core';
import {
  computeChrome,
  computeFieldFormatContext,
  estimateTextWidth,
} from '@opendata-ai/openchart-core';

import { emitSpecWarnings } from '../compile/spec-sugar';
import { resolveAnimation } from '../compiler/animation';
import type { NormalizedTableSpec } from '../compiler/types';
import { resolveObservationIdentities } from '../design/identity';
import { computeBarCell, computeColumnMax, computeColumnMin } from './bar-column';
import { computeCategoryColors } from './category-colors';
import { formatCell } from './format-cells';
import { computeHeatmapColors } from './heatmap';
import { paginateData } from './pagination';
import { buildSearchIndex, filterBySearch } from './search';
import { sortData } from './sort';
import { computeSparklineDomain, computeSparklineForRow, type SparklineData } from './sparkline';

// ---------------------------------------------------------------------------
// Column resolution
// ---------------------------------------------------------------------------

/**
 * Determine the cell type for a column based on its config.
 * Precedence: sparkline > bar > delta > heatmap > image > flag > categoryColors > text
 */
function determineCellType(col: ColumnConfig): ResolvedColumn['cellType'] {
  if (col.sparkline) return 'sparkline';
  if (col.bar) return 'bar';
  if (col.delta) return 'delta';
  if (col.heatmap) return 'heatmap';
  if (col.image) return 'image';
  if (col.flag) return 'flag';
  if (col.categoryColors) return 'category';
  return 'text';
}

/**
 * Keys whose values are numbers but not quantities. Right-aligning a zip code
 * or a year makes the column read as a measure it is not, and summing one into
 * a total row is nonsense.
 *
 * Tested against the snake_cased key, so `zipCode` and `zip_code` match alike.
 */
const NON_QUANTITATIVE_KEY = /(^|_)(id|zip|postal|code|year|fips)$/i;

/** `zipCode` -> `zip_Code`, so one snake_case pattern covers both conventions. */
function snakeCaseKey(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1_$2');
}

/**
 * Infer a column's field type: explicit `type` wins, otherwise probe the first
 * non-null value in the data.
 */
function inferColumnType(
  col: ColumnConfig,
  data: Record<string, unknown>[],
): ResolvedColumn['type'] {
  if (col.type) return col.type;
  if (NON_QUANTITATIVE_KEY.test(snakeCaseKey(col.key))) return 'nominal';

  for (const row of data) {
    const val = row[col.key];
    if (val == null) continue;
    if (typeof val === 'number') return 'quantitative';
    if (val instanceof Date) return 'temporal';
    return 'nominal';
  }
  return 'nominal';
}

/**
 * Infer alignment for a column.
 * Explicit `align` wins, then the resolved field type: quantitative right,
 * everything else left.
 */
function inferAlignment(
  col: ColumnConfig,
  type: ResolvedColumn['type'],
): 'left' | 'center' | 'right' {
  if (col.align) return col.align;
  return type === 'quantitative' ? 'right' : 'left';
}

/**
 * Horizontal padding inside a cell, both sides summed, in pixels. Mirrors
 * `packages/core/src/styles/table.css`: `padding: 12px 16px` at the default
 * density, `8px 12px` condensed, `16px 20px` relaxed. Cells are
 * `box-sizing: border-box`, so an estimate that undercounts the padding lands
 * below the cell's min-content width and the browser rescales the row.
 *
 * `table-mount.ts` also condenses at runtime under content pressure (more
 * columns than the rendered width can give 96px each). That width isn't known
 * at compile time, so the estimate follows the authored density only.
 */
function cellPaddingX(density: TableDensity | undefined): number {
  if (density === 'condensed') return 24;
  if (density === 'relaxed') return 40;
  return 32;
}

/**
 * Estimate the needed width for a column by measuring header and data values.
 * Samples up to 100 rows for estimation.
 */
function estimateColumnWidth(
  col: ColumnConfig,
  data: Record<string, unknown>[],
  fontSize: number,
  paddingX: number,
): number {
  const MIN_WIDTH = 60;

  // Visual columns get fixed widths (they render graphics, not text)
  if (col.sparkline) return 140;
  if (col.image) return (col.image.width ?? 24) + paddingX;
  if (col.flag) return 60;

  // Header width
  const label = col.label ?? col.key;
  const headerWidth = estimateTextWidth(label, fontSize, 600) + paddingX;

  // Sample data values
  const sampleSize = Math.min(100, data.length);
  let maxDataWidth = 0;

  for (let i = 0; i < sampleSize; i++) {
    const val = data[i][col.key];
    const text = val == null ? '' : String(val);
    const width = estimateTextWidth(text, fontSize, 400) + paddingX;
    if (width > maxDataWidth) maxDataWidth = width;
  }

  return Math.max(MIN_WIDTH, headerWidth, maxDataWidth);
}

/** Minimum column width, in pixels, after any fixed-width scaling. */
const MIN_COLUMN_WIDTH = 60;

/**
 * Resolve all columns: compute widths, types, alignment.
 *
 * `warnings` collects advisory messages (e.g. explicit widths overflowing
 * the container) for the caller to surface via `emitSpecWarnings`.
 */
function resolveColumns(
  columns: ColumnConfig[],
  data: Record<string, unknown>[],
  totalWidth: number,
  theme: ResolvedTheme,
  density: TableDensity | undefined,
  warnings: string[] = [],
): ResolvedColumn[] {
  const fontSize = theme.fonts.sizes.body;
  const paddingX = cellPaddingX(density);

  // Compute natural widths and identify fixed-width columns. Visual columns
  // (sparkline, image, flag) get fixed graphic sizes and an explicit `width`
  // is honored as-is; only columns without either participate in
  // proportional scaling to fill the container.
  const isFixed = columns.map((col) => !!(col.sparkline || col.image || col.flag || col.width));

  const naturalWidths = columns.map((col) => {
    if (col.width) {
      // Parse explicit width
      if (col.width.endsWith('px')) {
        return parseInt(col.width, 10) || 100;
      }
      if (col.width.endsWith('%')) {
        // Rounded like every other width, so a 33.3% column is 333px and not
        // 333.3px of fractional layout.
        return Math.round((parseFloat(col.width) / 100) * totalWidth) || 100;
      }
      return parseInt(col.width, 10) || 100;
    }
    return estimateColumnWidth(col, data, fontSize, paddingX);
  });

  // If explicit widths alone would overflow the space left after the
  // (non-explicit) visual-fixed columns, scale the explicit ones down
  // proportionally to fit, floored at MIN_COLUMN_WIDTH. Sparkline/image/flag
  // columns without an explicit width keep their natural graphic size.
  const explicitIndices = columns.map((_, i) => i).filter((i) => isFixed[i] && !!columns[i].width);
  const visualFixedTotal = columns.reduce(
    (sum, col, i) => sum + (isFixed[i] && !col.width ? naturalWidths[i] : 0),
    0,
  );
  const explicitTotal = explicitIndices.reduce((sum, i) => sum + naturalWidths[i], 0);
  const budgetForExplicit = totalWidth - visualFixedTotal;

  const scaledExplicitWidths = new Map<number, number>();
  if (explicitTotal > 0 && budgetForExplicit > 0 && explicitTotal > budgetForExplicit) {
    const scale = budgetForExplicit / explicitTotal;
    // Cumulative rounding: each column gets the running rounded target minus
    // the previous one, so the scaled widths sum to exactly budgetForExplicit
    // instead of drifting from independently rounding each column.
    let cumulative = 0;
    let cumulativeTarget = 0;
    let floored = false;
    for (const i of explicitIndices) {
      cumulativeTarget += naturalWidths[i] * scale;
      const target = Math.round(cumulativeTarget) - cumulative;
      const width = Math.max(MIN_COLUMN_WIDTH, target);
      if (width > target) floored = true;
      scaledExplicitWidths.set(i, width);
      cumulative += width;
    }
    const outcome = floored
      ? `scaled proportionally down, but at least one column hit the ${MIN_COLUMN_WIDTH}px ` +
        `minimum, so the table will still overflow.`
      : 'scaled proportionally to fit.';
    warnings.push(
      `[openchart] TABLE_WIDTH_OVERFLOW: explicit column widths summed to ${explicitTotal}px, ` +
        `exceeding the ${budgetForExplicit}px available in a ${totalWidth}px-wide table; ${outcome}`,
    );
  }

  const resolvedFixedWidths = naturalWidths.map((w, i) => scaledExplicitWidths.get(i) ?? w);

  // Fixed columns keep their (possibly scaled) width; remaining space goes
  // to text columns.
  const fixedTotal = resolvedFixedWidths.reduce((sum, w, i) => sum + (isFixed[i] ? w : 0), 0);
  const flexTotal = naturalWidths.reduce((sum, w, i) => sum + (isFixed[i] ? 0 : w), 0);
  const remainingWidth = totalWidth - fixedTotal;
  const flexScale = flexTotal > 0 && remainingWidth > 0 ? remainingWidth / flexTotal : 1;

  return columns.map((col, i) => {
    const type = inferColumnType(col, data);
    return {
      key: col.key,
      label: col.label ?? col.key,
      width: Math.max(
        MIN_COLUMN_WIDTH,
        isFixed[i] ? resolvedFixedWidths[i] : Math.round(naturalWidths[i] * flexScale),
      ),
      sortable: col.sortable ?? true,
      align: inferAlignment(col, type),
      type,
      // The first column leads the mobile card unless the author says otherwise.
      priority: col.priority ?? (i === 0 ? 1 : 2),
      cellType: determineCellType(col),
    };
  });
}

// ---------------------------------------------------------------------------
// Cell building
// ---------------------------------------------------------------------------

/** Screen-reader wording for a delta direction. */
const DIRECTION_WORD: Record<'up' | 'down' | 'flat', string> = {
  up: 'up',
  down: 'down',
  flat: 'unchanged',
};

/** Drop a leading +/-/minus sign from a formatted number. */
function stripSign(formatted: string): string {
  return formatted.replace(/^[+\u2212-]/, '');
}

/**
 * Build a fully resolved TableCell from a data value and column config.
 */
function buildCell(
  value: unknown,
  column: ColumnConfig,
  resolvedColumn: ResolvedColumn,
  heatmapStyle: CellStyle | undefined,
  categoryStyle: CellStyle | undefined,
  barData:
    | { barPercent: number; barOffset: number; barColor: string; isNegative: boolean }
    | undefined,
  sparklineData: SparklineData | null,
  locale?: string,
  context?: FieldFormatContext,
): TableCell {
  const base = formatCell(value, column, locale, context);

  // Apply font variant for number columns
  if (typeof value === 'number') {
    base.style = { ...base.style, fontVariant: 'tabular-nums' };
  }

  const cellType = resolvedColumn.cellType;

  switch (cellType) {
    case 'heatmap': {
      const merged = heatmapStyle ? { ...base.style, ...heatmapStyle } : base.style;
      return {
        ...base,
        cellType: 'heatmap',
        style: merged,
      };
    }
    case 'category': {
      const merged = categoryStyle ? { ...base.style, ...categoryStyle } : base.style;
      return {
        ...base,
        cellType: 'category',
        style: merged,
      };
    }
    case 'bar': {
      return {
        ...base,
        cellType: 'bar',
        barWidth: barData?.barPercent ?? 0,
        barOffset: barData?.barOffset ?? 0,
        barColor: barData?.barColor ?? '#ccc',
        isNegative: barData?.isNegative ?? false,
      };
    }
    case 'sparkline': {
      return {
        ...base,
        cellType: 'sparkline',
        sparklineData,
      };
    }
    case 'delta': {
      // A blank or non-numeric cell has no change to chip; render it as text.
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return { ...base, cellType: 'text' };
      }
      const delta = value;
      const invert = typeof column.delta === 'object' ? (column.delta.invert ?? false) : false;
      const direction = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
      const favorable = invert ? delta < 0 : delta > 0;
      const unfavorable = invert ? delta > 0 : delta < 0;
      return {
        ...base,
        // The arrow carries the direction, so a sign in the formatted value
        // would say it twice (and contradict it under `invert`).
        formattedValue: stripSign(base.formattedValue),
        cellType: 'delta',
        delta,
        direction,
        tone: favorable ? 'positive' : unfavorable ? 'negative' : 'neutral',
        aria: base.aria ?? `${DIRECTION_WORD[direction]} ${stripSign(base.formattedValue)}`,
      };
    }
    case 'image': {
      const src = typeof value === 'string' ? value : '';
      const imgConfig = column.image ?? {};
      return {
        ...base,
        cellType: 'image',
        src,
        imageWidth: imgConfig.width ?? 24,
        imageHeight: imgConfig.height ?? 24,
        rounded: imgConfig.rounded ?? false,
      };
    }
    case 'flag': {
      const code = typeof value === 'string' ? value : '';
      return {
        ...base,
        cellType: 'flag',
        countryCode: code,
      };
    }
    default: {
      return {
        ...base,
        cellType: 'text',
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Sort and totals
// ---------------------------------------------------------------------------

/**
 * Resolve the sort to compile with.
 *
 * Precedence: caller state (`options.sort`) > `spec.sort` > the first inline-bar
 * column, descending. `null` requests the original row order;
 * `undefined` lets the default apply.
 */
function resolveSort(
  spec: NormalizedTableSpec,
  columns: ResolvedColumn[],
  optionsSort: SortState | null | undefined,
): SortState | undefined {
  if (optionsSort) return optionsSort;
  if (optionsSort === null) return undefined;
  if (spec.sort) return spec.sort;

  const barColumn = columns.find((c) => c.cellType === 'bar' && c.sortable);
  return barColumn ? { column: barColumn.key, direction: 'desc' } : undefined;
}

/**
 * Build the totals footer over the filtered rows (the whole result set, not
 * just the visible page). Only quantitative text/bar/heatmap columns are
 * summed; sparklines, deltas, images, flags and categories stay blank.
 */
function buildTotalRow(
  label: string,
  columns: ColumnConfig[],
  resolvedColumns: ResolvedColumn[],
  rows: Record<string, unknown>[],
  locale?: string,
): TableTotalRow {
  const SUMMABLE = new Set<ResolvedColumn['cellType']>(['text', 'bar', 'heatmap']);

  const cells: TableCell[] = resolvedColumns.map((resolved, i) => {
    const blank: TableCell = {
      value: null,
      formattedValue: '',
      style: {},
      cellType: 'text',
    };

    const col = columns[i];
    if (col.total === false) return blank;
    if (resolved.type !== 'quantitative' || !SUMMABLE.has(resolved.cellType)) return blank;

    let sum = 0;
    let seen = false;
    for (const row of rows) {
      const v = row[resolved.key];
      if (typeof v === 'number' && Number.isFinite(v)) {
        sum += v;
        seen = true;
      }
    }
    if (!seen) return blank;

    const base = formatCell(sum, columns[i], locale);
    return {
      ...base,
      style: { ...base.style, fontVariant: 'tabular-nums' },
      cellType: 'text',
    };
  });

  return { label, cells };
}

// ---------------------------------------------------------------------------
// Main pipeline
// ---------------------------------------------------------------------------

/**
 * Compile a normalized table spec into a TableLayout.
 *
 * Pipeline:
 * 1. Resolve columns (widths, types, alignment)
 * 2. Build search index
 * 3. Sort data
 * 4. Filter by search
 * 5. Paginate
 * 6. Format visible cells and apply visual enhancements
 * 7. Return TableLayout
 */
export function compileTableLayout(
  spec: NormalizedTableSpec,
  options: CompileTableOptions,
  theme: ResolvedTheme,
): TableLayout {
  emitSpecWarnings(
    localeWarnings(
      spec.locale !== undefined
        ? spec.locale
        : options.theme?.locale !== undefined
          ? options.theme.locale
          : spec.theme?.locale,
    ),
    options.onWarn,
  );

  const data = spec.data;
  const darkMode = theme.isDark;

  // 1. Resolve columns
  const columnWarnings: string[] = [];
  const resolvedColumns = resolveColumns(
    spec.columns,
    data,
    options.width,
    theme,
    spec.density,
    columnWarnings,
  );
  emitSpecWarnings(columnWarnings, options.onWarn);

  // 1b. Resolve the sort: caller state wins, then the spec, then the first
  // inline-bar column descending (a bar column is a ranking by construction).
  // An explicit `options.sort === null` preserves the original row order.
  const sort = resolveSort(spec, resolvedColumns, options.sort);

  // Only year-named columns use the field context to suppress grouping.
  const yearName = /year/i;
  const formatContexts = new Map<string, FieldFormatContext>();
  for (const col of spec.columns) {
    if (col.format || (!yearName.test(col.key) && !yearName.test(col.label ?? ''))) continue;
    const values = data.map((row) => row[col.key]).filter((value) => typeof value === 'number');
    formatContexts.set(col.key, computeFieldFormatContext(values));
  }

  // 2. Build search index (over full dataset, using original indices)
  const searchIndex = spec.search
    ? buildSearchIndex(data, spec.columns, theme.locale, formatContexts)
    : new Map<number, string>();

  // 3. Track original indices through the pipeline
  let currentData = data;
  let originalIndices = data.map((_, i) => i);

  // 4. Sort
  if (sort) {
    const sorted = sortData(currentData, sort);
    // Map sorted originalIndices back through our current index mapping
    originalIndices = sorted.originalIndices.map((i) => originalIndices[i]);
    currentData = sorted.data;
  }

  // 5. Filter by search
  if (spec.search && options.search) {
    const filtered = filterBySearch(currentData, options.search, searchIndex, originalIndices);
    currentData = filtered.data;
    originalIndices = filtered.indices;
  }

  const totalFiltered = currentData.length;
  const filteredData = currentData;

  // 6. Paginate
  let pageSize = 0;
  let currentPage = 0;
  let paginationState: PaginationState | undefined;

  if (spec.pagination) {
    pageSize =
      options.pageSize ?? (typeof spec.pagination === 'object' ? spec.pagination.pageSize : 25);
    currentPage = options.page ?? 0;
    const paginated = paginateData(currentData, currentPage, pageSize);

    // Slice indices too
    const start = paginated.page * pageSize;
    const end = start + paginated.rows.length;
    const pageIndices = originalIndices.slice(start, end);

    currentData = paginated.rows;
    originalIndices = pageIndices;

    paginationState = {
      page: paginated.page,
      pageSize,
      totalRows: paginated.totalRows,
      totalPages: paginated.totalPages,
    };
  }

  // 7. Pre-compute visual enhancements for visible data columns
  // We need heatmap/category colors computed over the FULL dataset, then
  // applied only to visible rows.
  const heatmapMaps = new Map<string, Map<number, CellStyle>>();
  const categoryMaps = new Map<string, Map<number, CellStyle>>();
  const barMaxes = new Map<string, number>();
  const barMins = new Map<string, number>();
  const sparklineDomains = new Map<string, [number, number] | null>();

  for (let c = 0; c < spec.columns.length; c++) {
    const col = spec.columns[c];
    const resolved = resolvedColumns[c];

    if (resolved.cellType === 'heatmap' && col.heatmap) {
      heatmapMaps.set(col.key, computeHeatmapColors(data, col, theme, darkMode));
    }
    if (resolved.cellType === 'category' && col.categoryColors) {
      categoryMaps.set(col.key, computeCategoryColors(data, col, theme, darkMode));
    }
    if (resolved.cellType === 'bar' && col.bar) {
      barMaxes.set(col.key, computeColumnMax(data, col.key));
      barMins.set(col.key, computeColumnMin(data, col.key));
    }
    if (resolved.cellType === 'sparkline' && col.sparkline) {
      sparklineDomains.set(col.key, computeSparklineDomain(data, col.key, col.sparkline));
    }
  }

  const identities = spec.rowKey ? resolveObservationIdentities(data, spec.rowKey) : null;
  if (identities?.some((identity) => !identity.persistent))
    emitSpecWarnings(
      [
        'TABLE_ROW_KEY_AMBIGUOUS: rowKey contains duplicate or missing values; affected rows use revision-local identities.',
      ],
      options.onWarn,
    );

  // 8. Build rows from visible data
  const rows: TableRow[] = currentData.map((row, i) => {
    const origIdx = originalIndices[i];
    const rowId = identities?.[origIdx].observation ?? String(origIdx);

    const cells: TableCell[] = spec.columns.map((col, c) => {
      const resolved = resolvedColumns[c];
      const value = row[col.key];

      // Lookup visual enhancement data
      const heatmapStyle = heatmapMaps.get(col.key)?.get(origIdx);
      const categoryStyle = categoryMaps.get(col.key)?.get(origIdx);

      let barData:
        | { barPercent: number; barOffset: number; barColor: string; isNegative: boolean }
        | undefined;
      if (resolved.cellType === 'bar' && col.bar && typeof value === 'number') {
        barData = computeBarCell(
          value,
          col.bar,
          barMaxes.get(col.key) ?? 0,
          barMins.get(col.key) ?? 0,
          theme,
          darkMode,
        );
      }

      let sparklineData: SparklineData | null = null;
      if (resolved.cellType === 'sparkline' && col.sparkline) {
        sparklineData = computeSparklineForRow(
          row,
          col.key,
          col.sparkline,
          theme,
          darkMode,
          sparklineDomains.get(col.key),
        );
      }

      return buildCell(
        value,
        col,
        resolved,
        heatmapStyle,
        categoryStyle,
        barData,
        sparklineData,
        theme.locale,
        formatContexts.get(col.key),
      );
    });

    return { id: rowId, cells, data: row };
  });

  // 9. Compute chrome
  const watermark = spec.watermark;
  const chrome = computeChrome(
    spec.chrome,
    theme,
    options.width,
    options.measureText,
    'full',
    undefined,
    watermark,
  );

  // 10. Build a11y
  const titleText = spec.chrome.title?.text ?? '';
  const caption = titleText ? `Table: ${titleText}` : `Data table with ${data.length} rows`;

  return {
    width: options.width,
    measureText: options.measureText,
    chrome,
    columns: resolvedColumns,
    rows,
    sort,
    pagination: paginationState,
    search: {
      enabled: spec.search,
      placeholder: 'Search...',
      query: options.search ?? '',
    },
    stickyFirstColumn: spec.stickyFirstColumn,
    density: spec.density,
    striped: spec.striped,
    totalRow: spec.totalRow
      ? buildTotalRow(
          spec.totalRow.label,
          spec.columns,
          resolvedColumns,
          filteredData,
          theme.locale,
        )
      : undefined,
    a11y: {
      caption,
      summary: `${resolvedColumns.length} columns, ${totalFiltered} rows`,
      description: spec.a11y?.description?.trim() || null,
    },
    theme,
    animation: resolveAnimation(spec.animation),
    watermark,
  };
}

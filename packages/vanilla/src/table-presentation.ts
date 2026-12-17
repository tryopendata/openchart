/**
 * Table presentation: the layout mode and row density a table shows at a given
 * width, and where the totals label goes. The live mount and the static SVG
 * renderer both call these, so a table image is drawn in the same mode,
 * density and totals layout the reader sees at that width.
 */

import type { TableDensity, TableLayout, TableSpec } from '@opendata-ai/openchart-core';
import { BREAKPOINT_COMPACT_MAX, estimateTextWidth } from '@opendata-ai/openchart-core';

/** Width a text column needs before its values start wrapping. */
const MIN_READABLE_COLUMN_WIDTH = 96;

/** Below this width even a two-column table reads better condensed. */
const AUTO_CONDENSE_MAX_WIDTH = 560;

/** The layout mode and row density a table shows at one width. */
export interface TablePresentation {
  /**
   * `cards` and `priority` apply below 400 px per `mobileLayout`; `table`
   * otherwise, including `mobileLayout: 'scroll'` at any width.
   */
  mode: 'table' | 'cards' | 'priority';
  /** The spec's explicit `density` when set, else `condensed` under content pressure, else `regular`. */
  density: TableDensity;
}

/**
 * The live table's layout mode and density at `width`.
 *
 * Below 400 px the mode is `cards` (the default `mobileLayout`) or `priority`;
 * `scroll` keeps the full table. Density condenses only under real content
 * pressure: when `columnCount * 96 > width` or `width < 560`. An explicit
 * `spec.density` always wins.
 *
 * @param spec - The table spec; reads `mobileLayout` and `density`.
 * @param columnCount - The number of resolved columns.
 * @param width - The container width in pixels.
 * @returns The mode and density to draw.
 */
export function resolveTablePresentation(
  spec: TableSpec,
  columnCount: number,
  width: number,
): TablePresentation {
  return {
    mode: resolveMode(spec, width),
    density: spec.density ?? autoDensity(columnCount, width),
  };
}

function resolveMode(spec: TableSpec, width: number): TablePresentation['mode'] {
  if (width >= BREAKPOINT_COMPACT_MAX) return 'table';
  const mobileLayout = spec.mobileLayout ?? 'cards';
  if (mobileLayout === 'cards') return 'cards';
  if (mobileLayout === 'priority') return 'priority';
  return 'table';
}

// `getBreakpoint` calls everything up to 700px "medium", so keying density on
// it condensed every 600-720px editorial column that had room to breathe.
function autoDensity(columnCount: number, width: number): TableDensity {
  const condensed =
    columnCount * MIN_READABLE_COLUMN_WIDTH > width || width < AUTO_CONDENSE_MAX_WIDTH;
  return condensed ? 'condensed' : 'regular';
}

/** Class on the live footer's spanning label row, which carries no column. */
export const TOTAL_LABEL_ROW_CLASS = 'oc-table-total-label';

/** Per-density cell metrics from `table.css`. */
export interface DensityMetrics {
  paddingX: number;
  paddingY: number;
  fontSize: number;
  headerSize: number;
  barInset: number;
}

export const DENSITY_METRICS: Record<TableLayout['density'], DensityMetrics> = {
  condensed: { paddingX: 12, paddingY: 8, fontSize: 13, headerSize: 11, barInset: 5 },
  regular: { paddingX: 16, paddingY: 12, fontSize: 14, headerSize: 12, barInset: 8 },
  relaxed: { paddingX: 20, paddingY: 16, fontSize: 14, headerSize: 12, barInset: 12 },
};

/** A label can share the first column only if that cell is visible, empty and wide enough. */
export function totalLabelPlacement(
  layout: TableLayout,
  { mode, density }: TablePresentation = { mode: 'table', density: layout.density },
): 'none' | 'cell' | 'row' {
  const { totalRow, columns, measureText } = layout;
  if (!totalRow?.label) return 'none';
  const first = columns[0];
  // Cards hide priority 3 in table.css. Priority mode moves all secondary columns to Details.
  if (
    !first ||
    (mode === 'cards' && first.priority === 3) ||
    (mode === 'priority' && first.priority > 1) ||
    totalRow.cells[0]?.formattedValue ||
    totalRow.label.includes('\n')
  )
    return 'row';

  // Match prepareDraw: columns expand proportionally to fill a wider table.
  const sum = columns.reduce((width, column) => width + column.width, 0);
  const width =
    layout.width && sum > 0 && sum < layout.width
      ? Math.round((first.width / sum) * layout.width)
      : first.width;
  const { paddingX, fontSize } = DENSITY_METRICS[density] ?? DENSITY_METRICS.regular;
  const labelWidth = measureText
    ? measureText(totalRow.label, fontSize, 600).width
    : estimateTextWidth(totalRow.label, fontSize, 600);
  return labelWidth <= width - 2 * paddingX ? 'cell' : 'row';
}

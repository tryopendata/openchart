/**
 * Table presentation: the layout mode and row density a table shows at a given
 * width, and where the totals label goes. The live mount and the static SVG
 * renderer both call these, so a table image is drawn in the same mode,
 * density and totals layout the reader sees at that width.
 */

import type { TableDensity, TableSpec, TableTotalRow } from '@opendata-ai/openchart-core';
import { BREAKPOINT_COMPACT_MAX } from '@opendata-ai/openchart-core';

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

/** A label can share the first column only if that cell is visible, empty and wide enough. */
export function totalLabelPlacement(
  totalRow: TableTotalRow,
  firstCellAvailable: boolean,
): 'none' | 'cell' | 'row' {
  if (!totalRow.label) return 'none';
  return firstCellAvailable && !totalRow.cells[0]?.formattedValue ? 'cell' : 'row';
}

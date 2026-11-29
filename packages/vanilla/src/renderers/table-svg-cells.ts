/**
 * Table cell SVG renderers: one function per `TableCell` type, drawing a
 * compiled cell into its box for the static table renderer. Each follows the
 * geometry rules of its live HTML counterpart in `table-cells.ts`.
 */

import type {
  BarTableCell,
  CategoryTableCell,
  DeltaTableCell,
  FlagTableCell,
  HeatmapTableCell,
  ImageTableCell,
  ResolvedTheme,
  SparklineTableCell,
  TextTableCell,
} from '@opendata-ai/openchart-core';
import type { RenderContext } from '../render-context';

/** Where a cell is drawn: its outer rectangle in SVG user units and how its content sits inside it. */
export interface TableCellBox {
  /** Left edge of the cell. */
  x: number;
  /** Top edge of the cell. */
  y: number;
  /** Outer width of the cell, padding included. */
  width: number;
  /** Outer height of the cell (the row height). */
  height: number;
  /** Horizontal padding on each side; the content width is `width - 2 * paddingX`. */
  paddingX: number;
  /** The column's resolved alignment. */
  align: 'left' | 'center' | 'right';
}

/** What every cell renderer reads besides the cell and its box. */
export interface TableCellSVGContext {
  /** Element factory, id scope and precision for the render. */
  render: RenderContext;
  /** The table's resolved theme, for colors and fonts. */
  theme: ResolvedTheme;
}

/**
 * Draws a text cell as its formatted value, anchored per the column's alignment.
 *
 * @throws Not implemented yet.
 */
export function renderTextCellSVG(
  _cell: TextTableCell,
  _box: TableCellBox,
  _ctx: TableCellSVGContext,
): SVGElement {
  throw new Error('not implemented');
}

/**
 * Draws a heatmap cell: the cell's computed background fill behind its text.
 *
 * @throws Not implemented yet.
 */
export function renderHeatmapCellSVG(
  _cell: HeatmapTableCell,
  _box: TableCellBox,
  _ctx: TableCellSVGContext,
): SVGElement {
  throw new Error('not implemented');
}

/**
 * Draws a category cell: its value in a chip filled with the category color.
 *
 * @throws Not implemented yet.
 */
export function renderCategoryCellSVG(
  _cell: CategoryTableCell,
  _box: TableCellBox,
  _ctx: TableCellSVGContext,
): SVGElement {
  throw new Error('not implemented');
}

/**
 * Draws a bar cell: a rect `barWidth` of the content width, offset by `barOffset`, with its value.
 *
 * @throws Not implemented yet.
 */
export function renderBarCellSVG(
  _cell: BarTableCell,
  _box: TableCellBox,
  _ctx: TableCellSVGContext,
): SVGElement {
  throw new Error('not implemented');
}

/**
 * Draws a sparkline cell: a line, bars or columns from `sparklineData`, or nothing when it is null.
 *
 * @throws Not implemented yet.
 */
export function renderSparklineCellSVG(
  _cell: SparklineTableCell,
  _box: TableCellBox,
  _ctx: TableCellSVGContext,
): SVGElement {
  throw new Error('not implemented');
}

/**
 * Draws a delta cell: a chip with the signed change, colored by its tone.
 *
 * @throws Not implemented yet.
 */
export function renderDeltaCellSVG(
  _cell: DeltaTableCell,
  _box: TableCellBox,
  _ctx: TableCellSVGContext,
): SVGElement {
  throw new Error('not implemented');
}

/**
 * Draws an image cell as an `<image>` at the cell's image size, with the placeholder's box behind it.
 *
 * @throws Not implemented yet.
 */
export function renderImageCellSVG(
  _cell: ImageTableCell,
  _box: TableCellBox,
  _ctx: TableCellSVGContext,
): SVGElement {
  throw new Error('not implemented');
}

/**
 * Draws a flag cell as the country code's flag emoji.
 *
 * @throws Not implemented yet.
 */
export function renderFlagCellSVG(
  _cell: FlagTableCell,
  _box: TableCellBox,
  _ctx: TableCellSVGContext,
): SVGElement {
  throw new Error('not implemented');
}

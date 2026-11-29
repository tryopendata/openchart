/**
 * Table image export: draws a mounted table's state as standalone SVG with
 * `renderTableSVG`, inlines its images and fonts, and returns SVG text or a
 * rasterized PNG. `TableInstance.export('svg' | 'png')` delegates here.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { TableExportOptions, TableMountOptions, TableState } from './table-mount';

/** What `exportTable` needs from a mounted table. */
export interface TableExportInput {
  /** The spec the table currently draws. */
  spec: TableSpec;
  /** The container width in pixels; the image is drawn at this width. */
  width: number;
  /** The reader's current sort, search and page, or `null` when the table has not drawn. */
  state: TableState | null;
  /** The mount options, for theme, dark mode and watermark. */
  options: TableMountOptions;
}

/**
 * SVG text or a PNG of a mounted table in the requested state, at the container's width.
 *
 * `exportOptions.state` picks the reader's current view (default) or the
 * initial one: the spec's sort, no search, the first page. Images that fail to
 * load are drawn as placeholders and never reject the export.
 *
 * @param _input - The table's spec, width, state and mount options.
 * @param _format - `svg` resolves to SVG text; `png` resolves to a PNG blob.
 * @param _exportOptions - Raster `dpi`, font embedding and which state to draw.
 * @returns SVG text for `svg`, a PNG blob for `png`.
 * @throws Rejects when the table has not drawn or rasterizing fails. Not implemented yet.
 */
export function exportTable(
  _input: TableExportInput,
  _format: 'svg' | 'png',
  _exportOptions?: TableExportOptions,
): Promise<string | Blob> {
  throw new Error('not implemented');
}

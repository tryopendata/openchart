/**
 * Table image export: draws a mounted table's state as standalone SVG with
 * `renderTableSVG`, inlines its images and fonts, and returns SVG text or a
 * rasterized PNG. `TableInstance.export('svg' | 'png')` delegates here.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { embedFonts, exportPNG, exportSVG, usableBackground } from './export';
import { inlineImages } from './image-inline';
import { defaultElementFactory } from './renderers/svg-dom';
import { resolveDarkMode } from './resolve-dark-mode';
import type { StaticRenderOptions } from './static-common';
import { renderStaticTableParts } from './static-table';
import type { TableExportOptions, TableMountOptions, TableState } from './table-mount';
import type { Appearance } from './theme/appearance';

/** What `exportTable` needs from a mounted table. */
export interface TableExportInput {
  /** The spec the table currently draws. */
  spec: TableSpec;
  /** The container width in pixels; the image is drawn at this width. */
  width: number;
  /** The reader's current sort, search and page, or `null` when the table has not drawn. */
  state: TableState | null;
  /** The mount options, for the watermark, and for theme and dark mode without `appearance`. */
  options: TableMountOptions;
  /**
   * The appearance the table last drew with: typed theme, host sample and measurer.
   * Mounted tables pass it so both current and initial exports match the live view.
   */
  appearance?: Appearance<TableSpec>;
}

/**
 * SVG text or a PNG of a mounted table in the requested state, at the container's width.
 *
 * `exportOptions.state` picks the reader's current view (default) or the
 * initial one: the spec's sort, no search, the first page. Images that fail to
 * load are drawn as placeholders and never reject the export.
 *
 * @param input - The table's spec, width, state and mount options.
 * @param format - `svg` resolves to SVG text; `png` resolves to a PNG blob.
 * @param exportOptions - Raster `dpi`, background and color space, font embedding and which state to draw.
 * @returns SVG text for `svg`, a PNG blob for `png`.
 * @throws Rejects with an `Error` when the table has not drawn, or when rasterizing the PNG fails.
 */
export async function exportTable(
  input: TableExportInput,
  format: 'svg' | 'png',
  exportOptions: TableExportOptions = {},
): Promise<string | Blob> {
  if (!input.state)
    throw new Error(
      `Table export to ${format} failed: the table has not drawn. Export after the table mounts and before destroy().`,
    );
  const options = staticOptions(input, input.state, exportOptions.state ?? 'current');
  const { svg, theme } = renderStaticTableParts(input.spec, options, defaultElementFactory);
  await inlineImages(svg);
  if (exportOptions.embedFonts ?? true) await embedFonts(svg, exportOptions);
  if (format === 'svg') return exportSVG(svg);
  // Tables draw an opaque surface even for a transparent theme. A requested background goes
  // behind the theme's own one, as it does for charts, so draw that one instead.
  const backgroundColor = usableBackground(exportOptions.backgroundColor);
  if (backgroundColor)
    svg.querySelector('.oc-table-background')?.setAttribute('fill', theme.colors.background);
  try {
    return await exportPNG(svg, {
      dpi: exportOptions.dpi,
      backgroundColor,
      colorSpace: exportOptions.colorSpace,
      embedFonts: false,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Table PNG export failed while rasterizing the SVG: ${reason}`, {
      cause: error,
    });
  }
}

/** The static render options that draw `state` (or the spec's initial view) as the mount would. */
function staticOptions(
  input: TableExportInput,
  state: TableState,
  which: 'current' | 'initial',
): StaticRenderOptions {
  const { appearance, options } = input;
  // The static renderer cannot read the reader's color scheme, so `auto` is resolved here.
  const dark = appearance ? appearance.darkMode : resolveDarkMode(options.darkMode);
  return {
    width: input.width,
    theme: appearance ? appearance.theme : options.theme,
    hostTheme: appearance?.hostTheme,
    measureText: appearance?.compile.measureText,
    darkMode: dark ? 'force' : 'off',
    watermark: options.watermark,
    table:
      which === 'initial'
        ? { page: 0 }
        : { sort: state.sort, search: state.search, page: state.page },
  };
}

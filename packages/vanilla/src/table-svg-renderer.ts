/**
 * Table SVG renderer: draws a compiled `TableLayout` as one standalone SVG for
 * static rendering and image export. It draws from the layout alone, with
 * no search box or pagination controls, and reuses the chart chrome and
 * attribution renderers.
 */

import type { TableLayout } from '@opendata-ai/openchart-core';
import type { RenderContext } from './render-context';

/**
 * Draws a compiled table as one SVG: chrome, header, the layout's rows, totals, footer and watermark.
 *
 * @param _layout - The compiled table, already at the page, sort and density to draw.
 * @param _options - The render context: element factory, id scope and precision.
 * @returns The root `<svg>` element, sized to the table's width and its rows' height.
 * @throws Not implemented yet.
 */
export function renderTableSVG(
  _layout: TableLayout,
  _options: { context: RenderContext },
): SVGElement {
  throw new Error('not implemented');
}

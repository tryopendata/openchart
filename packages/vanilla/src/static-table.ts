/**
 * Static table rendering: compiles a table at a width and state, applies the
 * live table's presentation, and draws it with `renderTableSVG`. Used by
 * `renderStaticSVG` and by table image export, which imports only this path.
 */

import type { TableLayout, TableSpec } from '@opendata-ai/openchart-core';
import { compileTable } from '@opendata-ai/openchart-engine';
import type { ElementFactory } from './renderers/svg-dom';
import {
  finishStaticRoot,
  inlineStaticStyles,
  readStaticPrecision,
  type StaticRenderOptions,
  staticRenderContext,
} from './static-common';
import { type StaticElement, serialize, staticFactory } from './static-dom';
import { resolveTablePresentation } from './table-presentation';
import { fitColumnsToWidth, renderTableSVG } from './table-svg-renderer';

/**
 * A table drawn as standalone SVG, with a serializer for its markup.
 * @throws Error when `idPrefix` or `precision` is invalid, or when the spec does not compile.
 */
export function renderStaticTableParts(
  spec: TableSpec,
  options: StaticRenderOptions = {},
  factory: ElementFactory = staticFactory,
) {
  const precision = readStaticPrecision(options);
  const context = staticRenderContext(spec, options, factory, precision);
  const width = options.width ?? 640;
  const layout = compileTable(spec, {
    width,
    height: options.height ?? 420,
    theme: options.theme,
    hostTheme: options.hostTheme,
    onDiagnostic: options.onDiagnostic,
    darkMode: options.darkMode === 'force',
    renderer: options.renderer,
    watermark: options.watermark,
    measureText: options.measureText,
    onWarn: options.onWarn ?? (() => {}),
    sort: options.table?.sort,
    search: options.table?.search || undefined,
    page: options.table?.page ?? 0,
  });
  const svg = renderTableSVG(presentStaticTable(spec, layout, width), { context });
  finishStaticRoot(svg, layout.theme, options);
  inlineStaticStyles(svg, layout.theme);
  return {
    svg,
    theme: layout.theme,
    serialize: () => serialize(svg as unknown as StaticElement, { precision }),
  };
}

/**
 * The live table's density and phone mode at `width`, applied to a compiled
 * table. Priority and cards tables keep only the priority 1 columns, rescaled
 * to fill the width; a static image has nothing to expand, so it has no
 * Details column.
 */
function presentStaticTable(spec: TableSpec, layout: TableLayout, width: number): TableLayout {
  const { mode, density } = resolveTablePresentation(spec, layout.columns.length, width);
  if (mode === 'table') return { ...layout, density };
  const leading = layout.columns.flatMap((column, i) => (column.priority === 1 ? [i] : []));
  const keep = leading.length ? leading : [0];
  const columns = fitColumnsToWidth(
    keep.map((i) => layout.columns[i]),
    width,
  );
  const pick = <T>(cells: T[]) => keep.map((i) => cells[i]);
  return {
    ...layout,
    density,
    columns,
    rows: layout.rows.map((row) => ({ ...row, cells: pick(row.cells) })),
    totalRow: layout.totalRow && { ...layout.totalRow, cells: pick(layout.totalRow.cells) },
  };
}

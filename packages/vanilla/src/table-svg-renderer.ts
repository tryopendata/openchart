/**
 * Table SVG renderer: draws a compiled `TableLayout` as one standalone SVG for
 * static rendering and image export. It draws from the layout alone, with no
 * search box, pagination or sort controls, and reuses the chart chrome and
 * attribution renderers. Sizes follow `table.css`: rows are the density's
 * padding around a 24 px line, a 1 px rule apart, and each column is its
 * compiled width.
 */

import type { ResolvedColumn, TableCell, TableLayout } from '@opendata-ai/openchart-core';
import { estimateTextWidth, heuristicMeasure, wrapText } from '@opendata-ai/openchart-core';
import { wrapGraphic } from './a11y/graphic-root';
import type { RenderContext } from './render-context';
import { renderAttributionBrand } from './renderers/brand';
import { renderChromeElement, renderChromeRuleAndEyebrow } from './renderers/chrome';
import { setAttrs } from './renderers/svg-dom';
import {
  FLAG_LINE_HEIGHT,
  LINE_HEIGHT,
  renderBarCellSVG,
  renderCellBoxSVG,
  renderCellTextSVG,
  renderFlagCellSVG,
  renderHeatmapCellSVG,
  renderTextCellSVG,
  type TableCellBox,
  type TableCellSVGContext,
} from './renderers/table-svg-cells';
import { renderCategoryCellSVG, renderDeltaCellSVG } from './renderers/table-svg-chips';
import { imageContentHeight, renderImageCellSVG } from './renderers/table-svg-image';
import { renderSparklineCellSVG, sparklineContentHeight } from './renderers/table-svg-sparkline';
import { totalLabelPlacement } from './table-presentation';

/** Per-density cell metrics from `table.css`. */
interface DensityMetrics {
  paddingX: number;
  paddingY: number;
  fontSize: number;
  headerSize: number;
  barInset: number;
}

const DENSITY_METRICS: Record<TableLayout['density'], DensityMetrics> = {
  condensed: { paddingX: 12, paddingY: 8, fontSize: 13, headerSize: 11, barInset: 5 },
  regular: { paddingX: 16, paddingY: 12, fontSize: 14, headerSize: 12, barInset: 8 },
  relaxed: { paddingX: 20, paddingY: 16, fontSize: 14, headerSize: 12, barInset: 12 },
};

/** The hairline under each row. */
const RULE = 1;

/** Line pitch of a wrapped totals label, about 1.4 times the cell text. */
const LABEL_LINE_HEIGHT = 20;

/** A column's horizontal span in the drawn table. */
interface ColumnFrame {
  column: ResolvedColumn;
  x: number;
}

/** Everything the row drawers share for one table. */
interface TableDraw {
  layout: TableLayout;
  frames: ColumnFrame[];
  /** Width of the table: the columns' total, or the render width when that is wider. */
  width: number;
  metrics: DensityMetrics;
  cells: TableCellSVGContext;
}

/**
 * Draws a compiled table as one SVG: chrome, header, the layout's rows, totals, footer and watermark.
 *
 * The SVG is as wide as the larger of `layout.width` and the columns' total
 * width, and as tall as its chrome and rows.
 *
 * @param layout - The compiled table, already at the page, sort and density to draw.
 * @param options - The render context: element factory, id scope and precision.
 * @returns The root `<svg>` element.
 */
export function renderTableSVG(
  layout: TableLayout,
  options: { context: RenderContext },
): SVGElement {
  options.context.bodyFamily = layout.theme.fonts.family;
  const draw = prepareDraw(layout, options.context);
  const { chrome, theme } = layout;
  const top = chrome.topHeight > 0 ? theme.spacing.padding + chrome.topHeight : 0;
  const table = options.context.factory.svg('g');
  table.setAttribute('class', 'oc-table');
  let y = drawHeader(table, draw, top);
  y = drawBody(table, draw, y);
  if (layout.totalRow) y = drawTotal(table, draw, y);
  const width = Math.max(layout.width ?? 0, draw.width);
  const { svg, backdrop } = createRoot(layout, width, y + chrome.bottomHeight, options.context);
  svg.appendChild(drawTopChrome(layout, options.context));
  svg.appendChild(table);
  drawBottomChrome(svg, layout, y, options.context);
  wrapGraphic(svg, options.context, {
    label: graphicLabel(layout),
    backdrop,
  });
  return svg;
}

/**
 * Scales columns in proportion so their widths are whole pixels summing to exactly `width`.
 *
 * Rounds the running total rather than each width, so no rounding error builds up.
 */
export function fitColumnsToWidth(columns: ResolvedColumn[], width: number): ResolvedColumn[] {
  const total = columns.reduce((sum, column) => sum + column.width, 0);
  let cumulative = 0;
  return columns.map((column) => {
    const before = Math.round(cumulative);
    cumulative += (column.width / total) * width;
    return { ...column, width: Math.round(cumulative) - before };
  });
}

function prepareDraw(layout: TableLayout, render: RenderContext): TableDraw {
  const metrics = DENSITY_METRICS[layout.density] ?? DENSITY_METRICS.regular;
  const measureText = layout.measureText;
  const measure = measureText
    ? (text: string, size: number, weight?: number) => measureText(text, size, weight).width
    : estimateTextWidth;
  const total = layout.columns.reduce((sum, column) => sum + column.width, 0);
  // The live table is `width: 100%`, so columns narrower in total spread across it.
  const columns =
    layout.width && total < layout.width
      ? fitColumnsToWidth(layout.columns, layout.width)
      : layout.columns;
  let x = 0;
  const frames = columns.map((column) => {
    const frame = { column, x };
    x += column.width;
    return frame;
  });
  const cells = { render, theme: layout.theme, measure, fontWeight: 400, ...metrics };
  return { layout, frames, width: x, metrics, cells };
}

/** The height a cell's content needs before padding; the tallest cell sets its row's height. */
function cellContentHeight(cell: TableCell): number {
  if (cell.cellType === 'sparkline') return sparklineContentHeight(cell);
  if (cell.cellType === 'image') return imageContentHeight(cell);
  return cell.cellType === 'flag' ? FLAG_LINE_HEIGHT : LINE_HEIGHT;
}

/** Draws any cell by its `cellType`, returning its group: the box rect and the content. */
function renderCellSVG(cell: TableCell, box: TableCellBox, ctx: TableCellSVGContext) {
  if (cell.cellType === 'heatmap') return renderHeatmapCellSVG(cell, box, ctx);
  if (cell.cellType === 'category') return renderCategoryCellSVG(cell, box, ctx);
  if (cell.cellType === 'bar') return renderBarCellSVG(cell, box, ctx);
  if (cell.cellType === 'sparkline') return renderSparklineCellSVG(cell, box, ctx);
  if (cell.cellType === 'delta') return renderDeltaCellSVG(cell, box, ctx);
  if (cell.cellType === 'image') return renderImageCellSVG(cell, box, ctx);
  if (cell.cellType === 'flag') return renderFlagCellSVG(cell, box, ctx);
  return renderTextCellSVG(cell, box, ctx);
}

function createRoot(layout: TableLayout, width: number, height: number, render: RenderContext) {
  const svg = render.factory.svg('svg');
  setAttrs(svg, { width, height, viewBox: `0 0 ${width} ${height}`, class: 'oc-table-svg' });
  const background = render.factory.svg('rect');
  setAttrs(background, { class: 'oc-table-background', x: 0, y: 0, width, height });
  // The opaque canvas the live table paints on, even when the theme background is transparent.
  background.setAttribute('fill', layout.theme.colors.neutral.surface);
  return { svg, backdrop: background };
}

function cellBox(frame: ColumnFrame, y: number, height: number, draw: TableDraw): TableCellBox {
  const { width, align } = frame.column;
  return { x: frame.x, y, width, height, paddingX: draw.metrics.paddingX, align };
}

/** Draws the header labels as the live `th`: uppercase, tracked, in the muted ink. Returns the next row's top. */
function drawHeader(parent: SVGElement, draw: TableDraw, top: number): number {
  const { metrics, cells } = draw;
  const height = LINE_HEIGHT + 2 * metrics.paddingY;
  const header = cells.render.factory.svg('g');
  header.setAttribute('class', 'oc-table-header');
  const style = {
    fontSize: metrics.headerSize,
    fontWeight: 500,
    fill: draw.layout.theme.colors.neutral[600],
    letterSpacing: 0.04,
  };
  for (const frame of draw.frames) {
    const box = cellBox(frame, top, height, draw);
    const cell = renderCellBoxSVG(box, cells);
    cell.setAttribute('data-column', frame.column.key);
    cell.appendChild(renderCellTextSVG(frame.column.label.toUpperCase(), box, cells, style));
    header.appendChild(cell);
  }
  header.appendChild(rule(top + height, draw));
  parent.appendChild(header);
  return top + height + RULE;
}

/** Draws the layout's rows, striped when the layout says so. Returns the top below the last rule. */
function drawBody(parent: SVGElement, draw: TableDraw, top: number): number {
  const { factory } = draw.cells.render;
  const body = factory.svg('g');
  body.setAttribute('class', 'oc-table-body');
  let y = top;
  draw.layout.rows.forEach((row, index) => {
    const height = rowHeight(row.cells, draw.metrics);
    const group = factory.svg('g');
    setAttrs(group, { class: 'oc-table-row', 'data-row-id': row.id });
    // `tbody tr:nth-child(even)` in table.css: the second, fourth, ... row.
    if (draw.layout.striped && index % 2 === 1) group.appendChild(stripe(y, height, draw));
    drawCells(group, row.cells, y, height, draw, draw.cells);
    group.appendChild(rule(y + height, draw));
    body.appendChild(group);
    y += height + RULE;
  });
  parent.appendChild(body);
  return y;
}

/**
 * Draws the totals in bold, as `renderTfoot`: the label in the first column's
 * blank cell, or wrapped on its own lines above the sums. Returns its bottom.
 */
function drawTotal(parent: SVGElement, draw: TableDraw, top: number): number {
  const totalRow = draw.layout.totalRow;
  if (!totalRow) return top;
  const total = draw.cells.render.factory.svg('g');
  total.setAttribute('class', 'oc-table-total');
  const cells = { ...draw.cells, fontWeight: 600 };
  const firstWidth = (draw.frames[0]?.column.width ?? 0) - 2 * draw.metrics.paddingX;
  const fits =
    !totalRow.label.includes('\n') &&
    cells.measure(totalRow.label, cells.fontSize, cells.fontWeight) <= firstWidth;
  const placement = totalLabelPlacement(totalRow, fits);
  const sumsTop =
    placement === 'row' ? drawTotalLabelLines(total, totalRow.label, top, draw, cells) : top;
  const labeled = totalRow.cells.map((cell, index) =>
    index === 0 && placement === 'cell'
      ? ({ value: null, formattedValue: totalRow.label, style: {}, cellType: 'text' } as const)
      : cell,
  );
  const height = rowHeight(totalRow.cells, draw.metrics);
  drawCells(total, labeled, sumsTop, height, draw, cells);
  parent.appendChild(total);
  return sumsTop + height;
}

/**
 * Draws the totals label word-wrapped to the table's width, one text line per
 * `LABEL_LINE_HEIGHT`, with the density's top padding. Returns the sums' top.
 */
function drawTotalLabelLines(
  parent: SVGElement,
  label: string,
  top: number,
  draw: TableDraw,
  cells: TableCellSVGContext,
): number {
  const { paddingX, paddingY, fontSize } = draw.metrics;
  const style = { fontSize, fontWeight: cells.fontWeight, fill: draw.layout.theme.colors.text };
  const width = draw.width - 2 * paddingX;
  const lines = wrapText(
    label,
    fontSize,
    cells.fontWeight,
    width,
    draw.layout.measureText ?? heuristicMeasure,
  ).flatMap((line) => splitWideWord(line, width, cells));
  lines.forEach((line, index) => {
    const y = top + paddingY + index * LABEL_LINE_HEIGHT;
    const box = {
      x: 0,
      y,
      width: draw.width,
      height: LABEL_LINE_HEIGHT,
      paddingX,
      align: 'left' as const,
    };
    parent.appendChild(renderCellTextSVG(line, box, cells, style));
  });
  return top + paddingY + lines.length * LABEL_LINE_HEIGHT;
}

/** Word wrapping leaves a single long token intact. Match overflow-wrap: anywhere. */
function splitWideWord(line: string, width: number, cells: TableCellSVGContext): string[] {
  const fits = (text: string) => cells.measure(text, cells.fontSize, cells.fontWeight) <= width;
  if (fits(line)) return [line];
  const parts: string[] = [];
  let part = '';
  for (const character of line) {
    if (part && !fits(part + character)) {
      parts.push(part);
      part = '';
    }
    part += character;
  }
  return [...parts, part];
}

/**
 * The text of the SVG's accessible name: the author's description when there
 * is one, else the caption with the totals label so a reader hears it.
 */
function graphicLabel(layout: TableLayout): string {
  const { description, caption } = layout.a11y;
  if (description) return description;
  const label = layout.totalRow?.label;
  return label ? `${caption}. Totals row: ${label}` : caption;
}

function drawCells(
  parent: SVGElement,
  row: Array<TableCell | undefined>,
  y: number,
  height: number,
  draw: TableDraw,
  cells: TableCellSVGContext,
): void {
  draw.frames.forEach((frame, index) => {
    const box = cellBox(frame, y, height, draw);
    const cell = row[index];
    const group = cell ? renderCellSVG(cell, box, cells) : renderCellBoxSVG(box, cells);
    group.setAttribute('data-column', frame.column.key);
    parent.appendChild(group);
  });
}

/** The tallest cell's content plus the density's padding: a line sparkline or a tall image grows the row. */
function rowHeight(cells: Array<TableCell | undefined>, metrics: DensityMetrics): number {
  const content = cells.reduce((max, cell) => Math.max(max, cell ? cellContentHeight(cell) : 0), 0);
  return Math.max(LINE_HEIGHT, content) + 2 * metrics.paddingY;
}

function rule(y: number, draw: TableDraw): SVGElement {
  const line = draw.cells.render.factory.svg('line');
  setAttrs(line, {
    class: 'oc-table-rule',
    x1: 0,
    x2: draw.width,
    y1: y + RULE / 2,
    y2: y + RULE / 2,
  });
  setAttrs(line, { stroke: draw.layout.theme.colors.neutral.border, 'stroke-width': RULE });
  return line;
}

function stripe(y: number, height: number, draw: TableDraw): SVGElement {
  const rect = draw.cells.render.factory.svg('rect');
  setAttrs(rect, { class: 'oc-table-stripe', x: 0, y, width: draw.width, height });
  // `color-mix(in srgb, var(--oc-text) 3%, transparent)` in table.css.
  setAttrs(rect, { fill: draw.layout.theme.colors.text, 'fill-opacity': 0.03 });
  return rect;
}

function drawTopChrome(layout: TableLayout, render: RenderContext): SVGElement {
  const { chrome, measureText } = layout;
  const group = render.factory.svg('g');
  group.setAttribute('class', 'oc-chrome');
  renderChromeRuleAndEyebrow(group, chrome, measureText, render);
  for (const key of ['title', 'subtitle'] as const) {
    const element = chrome[key];
    if (element) renderChromeElement(group, element, `oc-${key}`, key, measureText, false, render);
  }
  return group;
}

/** Draws the source, byline and footer below the table, then the brand and watermark. */
function drawBottomChrome(
  svg: SVGElement,
  layout: TableLayout,
  bottom: number,
  render: RenderContext,
) {
  const { chrome, measureText } = layout;
  const group = render.factory.svg('g');
  group.setAttribute('class', 'oc-chrome oc-chrome-footer');
  for (const key of ['source', 'byline', 'footer'] as const) {
    const element = chrome[key];
    if (!element) continue;
    const placed = { ...element, y: bottom + element.y };
    renderChromeElement(group, placed, `oc-${key}`, key, measureText, false, render);
  }
  svg.appendChild(group);
  renderAttributionBrand(svg, chrome, bottom, measureText, true, render);
}

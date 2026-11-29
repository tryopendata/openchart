/**
 * Table cell SVG renderers for plain cells: the shared box and text
 * primitives, plus text, heatmap, bar and flag cells. Chips, sparklines and
 * images live beside this module. Each follows the geometry of its live
 * counterpart in `table-cells.ts` and the sizes in `table.css`: content
 * centered vertically, placed per the column's alignment inside the padding,
 * and text ellipsized to the inner width.
 */

import type {
  BarTableCell,
  FlagTableCell,
  HeatmapTableCell,
  ResolvedTheme,
  TableCell,
  TextTableCell,
} from '@opendata-ai/openchart-core';
import { truncateToWidth } from '@opendata-ai/openchart-core';
import type { RenderContext } from '../render-context';
import { setAttrs } from './svg-dom';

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
  /** Cell text size for the density, as `td` in `table.css`. */
  fontSize: number;
  /** Cell text weight: 400 in the body, 600 in the totals row. */
  fontWeight: number;
  /** Gap between a bar fill and the row's top and bottom edges for the density. */
  barInset: number;
  /** Text width in pixels, from the same measure the table compiled with. */
  measure: (text: string, fontSize: number, fontWeight?: number) => number;
}

/** How a run of text is set: size, weight, ink and extra tracking in em. */
export interface TableTextStyle {
  fontSize: number;
  fontWeight: number;
  fill: string;
  letterSpacing?: number;
}

/** A rectangle in SVG user units. */
export type Frame = { x: number; y: number; width: number; height: number };

/** One line of cell text, the `th, td` line box every row holds at least (`line-height` in `table.css`). */
export const LINE_HEIGHT = 24;
/** Measured in Chromium: a flag emoji at 1.2em needs a 25 px line. */
export const FLAG_LINE_HEIGHT = 25;

/** Draws an empty cell: its group and box rect, filled with `background` when there is one. */
export function renderCellBoxSVG(box: TableCellBox, ctx: TableCellSVGContext, background?: string) {
  const group = ctx.render.factory.svg('g');
  group.setAttribute('class', 'oc-table-cell');
  const rect = ctx.render.factory.svg('rect');
  setAttrs(rect, { class: 'oc-table-cell-box', x: box.x, y: box.y, width: box.width });
  setAttrs(rect, { height: box.height, fill: background ?? 'none' });
  group.appendChild(rect);
  return group;
}

/** Draws one line of text placed per the box's alignment and ellipsized to its inner width. */
export function renderCellTextSVG(
  text: string,
  box: TableCellBox,
  ctx: TableCellSVGContext,
  style: TableTextStyle,
): SVGElement {
  const tracking = (style.letterSpacing ?? 0) * style.fontSize;
  const measure = (value: string, size: number, weight?: number) =>
    ctx.measure(value, size, weight) + tracking * Array.from(value).length;
  const el = ctx.render.factory.svg('text');
  setAttrs(el, { x: textAnchorX(box), y: box.y + box.height / 2 });
  const anchor = { left: 'start', center: 'middle', right: 'end' }[box.align];
  setAttrs(el, { 'dominant-baseline': 'central', 'text-anchor': anchor });
  setAttrs(el, { 'font-size': style.fontSize, 'font-weight': style.fontWeight, fill: style.fill });
  if (style.letterSpacing) el.setAttribute('letter-spacing', `${style.letterSpacing}em`);
  el.textContent = truncateToWidth(text, inner(box), style.fontSize, style.fontWeight, measure);
  return el;
}

/** Draws a text cell as its formatted value, anchored per the column's alignment. */
export function renderTextCellSVG(
  cell: TextTableCell | HeatmapTableCell,
  box: TableCellBox,
  ctx: TableCellSVGContext,
): SVGElement {
  const group = renderCellBoxSVG(box, ctx, cell.style.backgroundColor);
  group.appendChild(renderCellTextSVG(cell.formattedValue, box, ctx, textStyle(cell, ctx)));
  return group;
}

/** Draws a heatmap cell: the cell's computed background fill behind its text. */
export function renderHeatmapCellSVG(
  cell: HeatmapTableCell,
  box: TableCellBox,
  ctx: TableCellSVGContext,
): SVGElement {
  const group = renderTextCellSVG(cell, box, ctx);
  group.classList.add('oc-table-heatmap');
  return group;
}

/** Draws a bar cell: a rect `barWidth` of the cell width at `barOffset`, inset per density, under its value. */
export function renderBarCellSVG(
  cell: BarTableCell,
  box: TableCellBox,
  ctx: TableCellSVGContext,
): SVGElement {
  const group = renderCellBoxSVG(box, ctx, cell.style.backgroundColor);
  // The live fill sits in whole percents of the cell's padding box.
  const share = (part: number) => (Math.round(part * 100) / 100) * box.width;
  const fill = ctx.render.factory.svg('rect');
  setAttrs(fill, { class: 'oc-table-bar-fill', x: box.x + share(cell.barOffset) });
  setAttrs(fill, { y: box.y + ctx.barInset, width: share(cell.barWidth) });
  setAttrs(fill, { height: box.height - 2 * ctx.barInset, rx: 2, fill: cell.barColor });
  fill.setAttribute('fill-opacity', ctx.theme.isDark ? '0.4' : '0.18');
  group.appendChild(fill);
  group.appendChild(renderCellTextSVG(cell.formattedValue, box, ctx, textStyle(cell, ctx)));
  return group;
}

/** Draws a flag cell as the country code's flag emoji, or its text when the code is not two letters. */
export function renderFlagCellSVG(
  cell: FlagTableCell,
  box: TableCellBox,
  ctx: TableCellSVGContext,
): SVGElement {
  const group = renderCellBoxSVG(box, ctx, cell.style.backgroundColor);
  const code = cell.countryCode?.length === 2 ? cell.countryCode.toUpperCase() : '';
  // Each letter maps to its Regional Indicator Symbol, 0x1F1A5 above ASCII.
  const emoji = [...code].map((c) => String.fromCodePoint(c.charCodeAt(0) + 0x1f1a5)).join('');
  const style = textStyle(cell, ctx);
  const flagStyle = emoji ? { ...style, fontSize: ctx.fontSize * 1.2 } : style;
  group.appendChild(renderCellTextSVG(emoji || cell.formattedValue, box, ctx, flagStyle));
  return group;
}

/** The box's content width: its width less the padding on both sides, never below zero. */
export function inner(box: TableCellBox): number {
  return Math.max(0, box.width - 2 * box.paddingX);
}

/** Left edge of content `width` wide, placed per the box's alignment inside its padding. */
export function contentLeft(box: TableCellBox, width: number): number {
  if (box.align === 'center') return box.x + (box.width - width) / 2;
  if (box.align === 'right') return box.x + box.width - box.paddingX - width;
  return box.x + box.paddingX;
}

/** The x a text line anchors at for the box's alignment: the padded left, the center or the padded right. */
export function textAnchorX(box: TableCellBox): number {
  if (box.align === 'center') return box.x + box.width / 2;
  if (box.align === 'right') return box.x + box.width - box.paddingX;
  return box.x + box.paddingX;
}

/** A body cell's text style: the density's size, the cell's weight or the row's, and its color or the theme text. */
export function textStyle(cell: TableCell, ctx: TableCellSVGContext): TableTextStyle {
  const fill = cell.style.color ?? ctx.theme.colors.text;
  return { fontSize: ctx.fontSize, fontWeight: cell.style.fontWeight ?? ctx.fontWeight, fill };
}

/**
 * Table cell SVG renderers: one function per `TableCell` type, drawing a
 * compiled cell into its box for the static table renderer. Each follows the
 * geometry of its live counterpart in `table-cells.ts` and the sizes in
 * `table.css`: content centered vertically, placed per the column's alignment
 * inside the padding, and text ellipsized to the inner width.
 */

import type {
  BarTableCell,
  CategoryTableCell,
  DeltaTableCell,
  FlagTableCell,
  HeatmapTableCell,
  ImageTableCell,
  ResolvedTheme,
  SparklineData,
  SparklineTableCell,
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

type Frame = { x: number; y: number; width: number; height: number };

/** One line of cell text (`line-height` in `table.css`). */
const LINE_HEIGHT = 24;
/** A line sparkline: a 28 px plot over an 11 px row of end values. */
const SPARK_PLOT = 28;
const SPARK_LABELS = 11;
/** Bar and column sparklines draw in an 80 x 20 view, scaled down to fit a narrow cell. */
const SPARK_VIEW = { width: 80, height: 20, padding: 2 };
/**
 * Measured in Chromium: the live `img` sits on its wrapper's baseline, so the
 * text descent below it adds 7 px; a flag emoji at 1.2em needs a 25 px line.
 */
const IMAGE_DESCENT = 7;
const FLAG_LINE_HEIGHT = 25;
const CHIP_HEIGHT = 20;
const CHIP_PAD = 8;
const DELTA_GLYPH = { up: '▲', down: '▼', flat: '–' } as const;

/**
 * The height a cell's content needs before padding; the tallest cell sets its row's height.
 *
 * @returns Pixels: one text line, a flag's line, an image with the descent below it, or a sparkline's plot.
 */
export function cellContentHeight(cell: TableCell): number {
  if (cell.cellType === 'sparkline' && cell.sparklineData?.count) {
    return cell.sparklineData.type === 'line' ? SPARK_PLOT + SPARK_LABELS : SPARK_VIEW.height;
  }
  if (cell.cellType === 'image') return Math.max(LINE_HEIGHT, cell.imageHeight + IMAGE_DESCENT);
  return cell.cellType === 'flag' ? FLAG_LINE_HEIGHT : LINE_HEIGHT;
}

/** Draws any cell by its `cellType`, returning its group: the box rect and the content. */
export function renderCellSVG(cell: TableCell, box: TableCellBox, ctx: TableCellSVGContext) {
  if (cell.cellType === 'heatmap') return renderHeatmapCellSVG(cell, box, ctx);
  if (cell.cellType === 'category') return renderCategoryCellSVG(cell, box, ctx);
  if (cell.cellType === 'bar') return renderBarCellSVG(cell, box, ctx);
  if (cell.cellType === 'sparkline') return renderSparklineCellSVG(cell, box, ctx);
  if (cell.cellType === 'delta') return renderDeltaCellSVG(cell, box, ctx);
  if (cell.cellType === 'image') return renderImageCellSVG(cell, box, ctx);
  if (cell.cellType === 'flag') return renderFlagCellSVG(cell, box, ctx);
  return renderTextCellSVG(cell, box, ctx);
}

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
  const x = { left: box.x + box.paddingX, center: box.x + box.width / 2 }[box.align as 'left'];
  setAttrs(el, { x: x ?? box.x + box.width - box.paddingX, y: box.y + box.height / 2 });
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

/** Draws a category cell: its value in a chip of the category tint, led by a dot in the category color. */
export function renderCategoryCellSVG(
  cell: CategoryTableCell,
  box: TableCellBox,
  ctx: TableCellSVGContext,
): SVGElement {
  const group = renderCellBoxSVG(box, ctx);
  const dot = cell.style.accent ? 12 : 0;
  const style = { fontSize: 12, fontWeight: 500, fill: cell.style.color ?? ctx.theme.colors.text };
  const label = fitToWidth(cell.formattedValue, inner(box) - 2 * CHIP_PAD - dot, style, ctx);
  const width = 2 * CHIP_PAD + dot + ctx.measure(label, 12, 500);
  const chip = chipRect(box, width, CHIP_HEIGHT / 2, ctx);
  setAttrs(chip, { class: 'oc-table-chip', fill: cell.style.backgroundColor ?? 'none' });
  group.appendChild(chip);
  const left = Number(chip.getAttribute('x')) + CHIP_PAD;
  if (cell.style.accent) {
    const circle = ctx.render.factory.svg('circle');
    setAttrs(circle, { class: 'oc-table-chip-dot', cx: left + 3, cy: box.y + box.height / 2 });
    setAttrs(circle, { r: 3, fill: cell.style.accent });
    group.appendChild(circle);
  }
  group.appendChild(textAt(label, left + dot, box, style, ctx));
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

/** Draws a sparkline cell: a line, bars or columns from `sparklineData`, or its text when that is null. */
export function renderSparklineCellSVG(
  cell: SparklineTableCell,
  box: TableCellBox,
  ctx: TableCellSVGContext,
): SVGElement {
  const data = cell.sparklineData;
  if (!data?.count) return renderTextCellSVG({ ...cell, cellType: 'text' }, box, ctx);
  const group = renderCellBoxSVG(box, ctx, cell.style.backgroundColor);
  const plot = ctx.render.factory.svg('g');
  plot.setAttribute('class', 'oc-table-sparkline');
  if (data.type === 'line') drawLineSparkline(plot, data, box, ctx);
  else drawBarSparkline(plot, data, box, ctx);
  group.appendChild(plot);
  return group;
}

/** Draws a delta cell: a chip with the direction arrow and the signed change, colored by its tone. */
export function renderDeltaCellSVG(
  cell: DeltaTableCell,
  box: TableCellBox,
  ctx: TableCellSVGContext,
): SVGElement {
  const group = renderCellBoxSVG(box, ctx, cell.style.backgroundColor);
  const { colors } = ctx.theme;
  const tone = cell.tone === 'neutral' ? undefined : colors[cell.tone];
  const style = { fontSize: ctx.fontSize, fontWeight: 500, fill: tone ?? colors.neutral[600] };
  const glyph = DELTA_GLYPH[cell.direction];
  const glyphWidth = ctx.measure(glyph, style.fontSize * 0.8, 500) + 4;
  const value = fitToWidth(cell.formattedValue, inner(box) - 2 * CHIP_PAD - glyphWidth, style, ctx);
  const width = 2 * CHIP_PAD + glyphWidth + ctx.measure(value, style.fontSize, 500);
  const chip = chipRect(box, width, 6, ctx);
  setAttrs(chip, { class: 'oc-table-delta-chip', fill: tone ?? colors.text });
  chip.setAttribute('fill-opacity', tone ? '0.1' : '0.06');
  group.appendChild(chip);
  const text = textAt('', Number(chip.getAttribute('x')) + CHIP_PAD, box, style, ctx);
  const arrow = ctx.render.factory.svg('tspan');
  arrow.setAttribute('font-size', String(style.fontSize * 0.8));
  arrow.textContent = glyph;
  const number = ctx.render.factory.svg('tspan');
  number.setAttribute('dx', '4');
  number.textContent = value;
  text.append(arrow, number);
  group.appendChild(text);
  return group;
}

/**
 * Draws an image cell as an `<image>` at the cell's image size, over a hidden placeholder.
 *
 * The placeholder is a box the image's size in the theme's neutral surface
 * with a 1 px gridline edge, holding the alt text unless that text is the link
 * itself. It shows when the cell has no link, or when `inlineImages` cannot
 * fetch the image and removes it.
 */
export function renderImageCellSVG(
  cell: ImageTableCell,
  box: TableCellBox,
  ctx: TableCellSVGContext,
): SVGElement {
  const group = renderCellBoxSVG(box, ctx, cell.style.backgroundColor);
  const size = { width: cell.imageWidth, height: cell.imageHeight };
  const top = box.y + (box.height - Math.max(LINE_HEIGHT, size.height + IMAGE_DESCENT)) / 2;
  const frame = { x: contentLeft(box, size.width), y: top, ...size };
  const wrapper = ctx.render.factory.svg('g');
  wrapper.setAttribute('class', 'oc-table-image');
  wrapper.appendChild(imagePlaceholder(cell, frame, ctx));
  if (cell.src) {
    const image = ctx.render.factory.svg('image');
    setAttrs(image, { href: cell.src, ...frame, preserveAspectRatio: 'xMidYMid slice' });
    if (cell.rounded) image.setAttribute('clip-path', `url(#${roundClip(wrapper, frame, ctx)})`);
    wrapper.appendChild(image);
  }
  group.appendChild(wrapper);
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

function drawLineSparkline(
  plot: SVGElement,
  data: SparklineData,
  box: TableCellBox,
  ctx: TableCellSVGContext,
) {
  const left = box.x + box.paddingX;
  const width = inner(box);
  const top = box.y + (box.height - SPARK_PLOT - SPARK_LABELS) / 2;
  // As the live cell: 4 px above and below a 20 px line band.
  const ys = data.points.map((point) => top + 4 + (1 - point.y) * (SPARK_PLOT - 8));
  const line = ctx.render.factory.svg('polyline');
  const points = data.points.map((point, i) => `${left + point.x * width},${ys[i]}`);
  setAttrs(line, { points: points.join(' '), fill: 'none', stroke: data.color });
  setAttrs(line, { 'stroke-width': 1.25, 'stroke-linejoin': 'round' });
  plot.appendChild(line);
  for (const [cx, cy] of [
    [left + 2.5, ys[0]],
    [left + width - 2.5, ys[ys.length - 1]],
  ]) {
    const dot = ctx.render.factory.svg('circle');
    setAttrs(dot, { class: 'oc-table-sparkline-dot', cx, cy, r: 2.5, fill: data.color });
    plot.appendChild(dot);
  }
  const labels: Frame = { x: left, y: top + SPARK_PLOT, width, height: SPARK_LABELS };
  const style = { fontSize: 11, fontWeight: 400, fill: ctx.theme.colors.neutral.secondary };
  for (const [value, align] of [
    [data.startValue, 'left'],
    [data.endValue, 'right'],
  ] as const)
    plot.appendChild(
      renderCellTextSVG(endValue(value), { ...labels, paddingX: 0, align }, ctx, style),
    );
}

function drawBarSparkline(
  plot: SVGElement,
  data: SparklineData,
  box: TableCellBox,
  ctx: TableCellSVGContext,
) {
  const { width, height, padding } = SPARK_VIEW;
  // The live svg is 100% wide with an 80 x 20 viewBox, so it scales down to fit and centers.
  const scale = Math.min(1, inner(box) / width);
  const x = box.x + box.paddingX + (inner(box) - width * scale) / 2;
  plot.setAttribute(
    'transform',
    `translate(${x},${box.y + (box.height - height * scale) / 2}) scale(${scale})`,
  );
  const count = data.bars.length;
  const span = (length: number) => Math.max(1, (length - 2 * padding - (count - 1)) / count);
  data.bars.forEach((value, i) => {
    const rect = ctx.render.factory.svg('rect');
    const across = padding + i * (span(data.type === 'column' ? width : height) + 1);
    const column = data.type === 'column';
    const length = Math.max(1, value * ((column ? height : width) - 2 * padding));
    if (column)
      setAttrs(rect, {
        x: across,
        y: height - padding - length,
        width: span(width),
        height: length,
      });
    else setAttrs(rect, { x: padding, y: across, width: length, height: span(height) });
    setAttrs(rect, { class: 'oc-table-sparkline-bar', rx: 1.5, fill: data.color });
    plot.appendChild(rect);
  });
}

/** The live cell's end-value format: no decimals from 100 up, grouped from 1000, else one decimal. */
function endValue(value: number): string {
  if (Math.abs(value) >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(1);
}

function inner(box: TableCellBox): number {
  return Math.max(0, box.width - 2 * box.paddingX);
}

/** Left edge of content `width` wide, placed per the box's alignment inside its padding. */
function contentLeft(box: TableCellBox, width: number): number {
  if (box.align === 'center') return box.x + (box.width - width) / 2;
  if (box.align === 'right') return box.x + box.width - box.paddingX - width;
  return box.x + box.paddingX;
}

function textStyle(cell: TableCell, ctx: TableCellSVGContext): TableTextStyle {
  const fill = cell.style.color ?? ctx.theme.colors.text;
  return { fontSize: ctx.fontSize, fontWeight: cell.style.fontWeight ?? ctx.fontWeight, fill };
}

function fitToWidth(text: string, budget: number, style: TableTextStyle, ctx: TableCellSVGContext) {
  return truncateToWidth(text, budget, style.fontSize, style.fontWeight, ctx.measure);
}

function chipRect(box: TableCellBox, width: number, radius: number, ctx: TableCellSVGContext) {
  const rect = ctx.render.factory.svg('rect');
  const y = box.y + (box.height - CHIP_HEIGHT) / 2;
  setAttrs(rect, { x: contentLeft(box, width), y, width, height: CHIP_HEIGHT, rx: radius });
  return rect;
}

/** Start-anchored text at `x`, already fitted by the caller. */
function textAt(
  text: string,
  x: number,
  box: TableCellBox,
  style: TableTextStyle,
  ctx: TableCellSVGContext,
) {
  const unbounded = {
    ...box,
    x,
    width: Number.POSITIVE_INFINITY,
    paddingX: 0,
    align: 'left' as const,
  };
  return renderCellTextSVG(text, unbounded, ctx, style);
}

function imagePlaceholder(
  cell: ImageTableCell,
  frame: Frame,
  ctx: TableCellSVGContext,
): SVGElement {
  const { colors } = ctx.theme;
  const placeholder = ctx.render.factory.svg('g');
  placeholder.setAttribute('class', 'oc-table-image-placeholder');
  if (cell.src) placeholder.setAttribute('display', 'none');
  const rect = ctx.render.factory.svg('rect');
  setAttrs(rect, {
    ...frame,
    rx: cell.rounded ? frame.width / 2 : 0,
    fill: colors.neutral.surface,
  });
  setAttrs(rect, { stroke: colors.gridline, 'stroke-width': 1 });
  placeholder.appendChild(rect);
  // The engine sets formattedValue to the link itself, which only clips to a fragment of a URL.
  const alt = cell.formattedValue === cell.src ? '' : cell.formattedValue;
  const style = { fontSize: 10, fontWeight: 400, fill: colors.neutral.secondary };
  if (alt)
    placeholder.appendChild(
      renderCellTextSVG(alt, { ...frame, paddingX: 1, align: 'center' }, ctx, style),
    );
  return placeholder;
}

/** Adds a clip the image frame's ellipse to `parent`, as the live `border-radius: 50%`, and returns its id. */
function roundClip(parent: SVGElement, frame: Frame, ctx: TableCellSVGContext): string {
  const id = ctx.render.ids.next('oc-table-clip');
  const clip = ctx.render.factory.svg('clipPath');
  clip.setAttribute('id', id);
  const ellipse = ctx.render.factory.svg('ellipse');
  setAttrs(ellipse, { cx: frame.x + frame.width / 2, cy: frame.y + frame.height / 2 });
  setAttrs(ellipse, { rx: frame.width / 2, ry: frame.height / 2 });
  clip.appendChild(ellipse);
  parent.appendChild(clip);
  return id;
}

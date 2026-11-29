/**
 * Table sparkline cell SVG renderer: a line over its end values, or bars or
 * columns in the live cell's 80 x 20 view.
 */

import type { SparklineData, SparklineTableCell } from '@opendata-ai/openchart-core';
import { setAttrs } from './svg-dom';
import {
  type Frame,
  inner,
  LINE_HEIGHT,
  renderCellBoxSVG,
  renderCellTextSVG,
  renderTextCellSVG,
  type TableCellBox,
  type TableCellSVGContext,
} from './table-svg-cells';

/** A line sparkline: a 28 px plot over an 11 px row of end values. */
const SPARK_PLOT = 28;
const SPARK_LABELS = 11;
/** Bar and column sparklines draw in an 80 x 20 view, scaled down to fit a narrow cell. */
const SPARK_VIEW = { width: 80, height: 20, padding: 2 };

/** The height a sparkline cell's content needs: the line's plot and labels, the bar view, or one text line. */
export function sparklineContentHeight(cell: SparklineTableCell): number {
  if (!cell.sparklineData?.count) return LINE_HEIGHT;
  return cell.sparklineData.type === 'line' ? SPARK_PLOT + SPARK_LABELS : SPARK_VIEW.height;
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

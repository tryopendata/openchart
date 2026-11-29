/**
 * Table chip cell SVG renderers: category and delta cells, each a rounded
 * chip sized to its fitted label and placed per the column's alignment.
 */

import type { CategoryTableCell, DeltaTableCell } from '@opendata-ai/openchart-core';
import { truncateToWidth } from '@opendata-ai/openchart-core';
import { setAttrs } from './svg-dom';
import {
  contentLeft,
  inner,
  renderCellBoxSVG,
  renderCellTextSVG,
  type TableCellBox,
  type TableCellSVGContext,
  type TableTextStyle,
} from './table-svg-cells';

const CHIP_HEIGHT = 20;
const CHIP_PAD = 8;
const DELTA_GLYPH = { up: '▲', down: '▼', flat: '–' } as const;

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

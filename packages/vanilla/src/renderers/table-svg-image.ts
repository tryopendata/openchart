/**
 * Table image cell SVG renderer: an `<image>` at the cell's image size over
 * a placeholder that shows when the image is missing or cannot be inlined.
 */

import type { ImageTableCell } from '@opendata-ai/openchart-core';
import { setAttrs } from './svg-dom';
import {
  contentLeft,
  type Frame,
  LINE_HEIGHT,
  renderCellBoxSVG,
  renderCellTextSVG,
  type TableCellBox,
  type TableCellSVGContext,
} from './table-svg-cells';

/**
 * Measured in Chromium: the live `img` sits on its wrapper's baseline, so the
 * text descent below it adds 7 px.
 */
const IMAGE_DESCENT = 7;

/** The height an image cell's content needs: the image with the descent below it, or one text line. */
export function imageContentHeight(cell: ImageTableCell): number {
  return Math.max(LINE_HEIGHT, cell.imageHeight + IMAGE_DESCENT);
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
  const top = box.y + (box.height - imageContentHeight(cell)) / 2;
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

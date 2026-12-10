/**
 * Synchronous host measurement. Resolved CSS width/height give the used layout
 * size before transforms, with fractions that offsetWidth/clientWidth round away.
 * Use box-sizing, padding and borders to read either the content or the border box.
 */
const pixels = (value: string): number => Number.parseFloat(value) || 0;

function axisScale(screen: number, layout: number): number {
  const scale = screen / layout;
  return scale > 0 && Number.isFinite(scale) ? scale : 1;
}

function boxSize(
  el: Element,
  borderBox: boolean,
  requireLayoutBox = false,
): { width: number; height: number } {
  if (!el.isConnected || !el.getClientRects().length) return { width: 0, height: 0 };

  const style = getComputedStyle(el);
  if (style.display === 'none' || style.display === 'contents') return { width: 0, height: 0 };

  const padX = pixels(style.paddingLeft) + pixels(style.paddingRight);
  const padY = pixels(style.paddingTop) + pixels(style.paddingBottom);
  const borderX = pixels(style.borderLeftWidth) + pixels(style.borderRightWidth);
  const borderY = pixels(style.borderTopWidth) + pixels(style.borderBottomWidth);
  const usesBorderBox = style.boxSizing === 'border-box';
  // Non-layout DOMs can report client rects even under display:none. Real
  // browsers skip those elements above, and report pixel sizes for block boxes.
  if (!el.clientWidth && !el.clientHeight) {
    for (let ancestor = el.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (getComputedStyle(ancestor).display === 'none') return { width: 0, height: 0 };
    }
  }

  let rect: DOMRect | undefined;
  function axis(
    value: string,
    padding: number,
    border: number,
    client: number,
    offset: number,
    key: 'width' | 'height',
  ) {
    // Race uses its fallback when there is no measurable client box, even
    // if a DOM without layout reports an authored CSS dimension.
    if (requireLayoutBox && !client) return 0;
    if (!value.endsWith('px')) {
      // Some elements have no resolved CSS size (e.g. inline elements).
      // DOM test fixtures can also supply a box without resolving CSS.
      if (offset || client) return Math.max(0, borderBox ? offset : client - padding);
      rect ??= el.getBoundingClientRect();
      return Math.max(0, borderBox ? rect[key] : rect[key] - padding - border);
    }

    // The rounded DOM metrics differ by the borders plus any classic scrollbar.
    const measured = offset - client - border;
    const gutter = measured > 1 ? measured : 0;
    // A resolved content-box width already excludes the scrollbar; a
    // border-box width includes it.
    const size = pixels(value);
    if (usesBorderBox) return borderBox ? size : Math.max(0, size - padding - border - gutter);
    return borderBox ? size + padding + border + gutter : size;
  }

  return {
    width: axis(
      style.width,
      padX,
      borderX,
      el.clientWidth,
      el instanceof HTMLElement ? el.offsetWidth : 0,
      'width',
    ),
    height: axis(
      style.height,
      padY,
      borderY,
      el.clientHeight,
      el instanceof HTMLElement ? el.offsetHeight : 0,
      'height',
    ),
  };
}

/**
 * Layout (pre-transform) content-box size in fractional CSS px, or zero if
 * hidden or detached. The race requires a resolved layout box so it can use
 * its own fallback when the host has no available content area.
 */
export function layoutSize(
  el: Element,
  { requireLayoutBox = false } = {},
): { width: number; height: number } {
  return boxSize(el, false, requireLayoutBox);
}

/** Screen px per layout px on each axis, including ancestor scales. */
export function layoutScale(el: Element): { x: number; y: number } {
  const { width, height } = boxSize(el, true);
  const rect = el.getBoundingClientRect();
  // Compare border boxes on both sides so padding and borders don't affect the scale.
  return {
    x: axisScale(rect.width, width),
    y: axisScale(rect.height, height),
  };
}

/** Map SVG coordinates into the CSS containing block of a sibling HTML overlay. */
export function svgLayoutTransform(svg: SVGSVGElement, container: HTMLElement) {
  const scale = layoutScale(container);
  const host = container.getBoundingClientRect();
  const rect = svg.getBoundingClientRect();
  const viewBox = svg.viewBox?.baseVal;
  const transform = svg.getScreenCTM?.();
  return {
    x:
      ((transform?.e ?? rect.left) - host.left) / scale.x -
      container.clientLeft +
      container.scrollLeft,
    y:
      ((transform?.f ?? rect.top) - host.top) / scale.y - container.clientTop + container.scrollTop,
    scaleX:
      (transform?.a ?? (viewBox?.width && rect.width ? rect.width / viewBox.width : scale.x)) /
      scale.x,
    scaleY:
      (transform?.d ?? (viewBox?.height && rect.height ? rect.height / viewBox.height : scale.y)) /
      scale.y,
  };
}

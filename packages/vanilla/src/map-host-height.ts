/** Track the host's height constraint separately from the SVG and playback strip it contains. */
export function createMapHostHeight(container: HTMLElement) {
  let lastHostHeight = 0;
  let lastRenderedHeight: number | null = null;

  return {
    measure(height: number): number {
      const isOwnHeight =
        lastRenderedHeight !== null && Math.abs(height - lastRenderedHeight) < 0.5;
      if (isOwnHeight) {
        // The SVG can hold a min-height host open while its CSS minimum changes.
        const minHeight = getComputedStyle(container).minHeight;
        const minHeightPx = minHeight.endsWith('px') ? Number.parseFloat(minHeight) : 0;
        if (minHeightPx > 0) lastHostHeight = minHeightPx;
        return lastHostHeight;
      }

      if (height > 0) lastHostHeight = height;
      return height;
    },
    rendered(svgHeight: number, stripHeight: number): void {
      lastRenderedHeight = svgHeight + stripHeight;
    },
  };
}

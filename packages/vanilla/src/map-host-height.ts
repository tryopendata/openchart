/**
 * Track the host's height constraint separately from the SVG and playback strip it contains.
 *
 * A host's measured height can be the mount's own output: a `min-height` host that grew
 * around a spec-sized SVG still measures that SVG after the spec height is removed. Reading
 * it back would pin the map at its old size, so `measure` recognises its own output and
 * returns the host's real constraint instead.
 */
export function createMapHostHeight(container: HTMLElement) {
  let lastHostHeight = 0;
  let lastRenderedHeight: number | null = null;

  /** Content-box `min-height` in px, or 0 when unset or not in px. */
  function minContentHeight(): number {
    const style = getComputedStyle(container);
    if (!style.minHeight.endsWith('px')) return 0;
    let min = Number.parseFloat(style.minHeight);
    if (style.boxSizing === 'border-box') {
      for (const side of [
        style.paddingTop,
        style.paddingBottom,
        style.borderTopWidth,
        style.borderBottomWidth,
      ]) {
        min -= Number.parseFloat(side) || 0;
      }
    }
    return Math.max(0, min);
  }

  return {
    /** The host's height budget, given its measured content-box height. */
    measure(height: number): number {
      const isOwnHeight =
        lastRenderedHeight !== null && Math.abs(height - lastRenderedHeight) < 0.5;
      if (!isOwnHeight) {
        if (height > 0) lastHostHeight = height;
        return height;
      }
      // Our output fills a box the host sized itself (a fixed or stretched height): the
      // measurement is the constraint.
      if (Math.abs(height - lastHostHeight) < 0.5) return lastHostHeight;
      // Our SVG grew the host past its own size. Its min-height is the constraint, and it
      // can change underneath us (a breakpoint's min-height).
      const min = minContentHeight();
      if (min > 0) lastHostHeight = min;
      return lastHostHeight;
    },
    /** Record the height the last render put in the host (SVG plus playback strip). */
    rendered(svgHeight: number, stripHeight: number): void {
      lastRenderedHeight = svgHeight + stripHeight;
    },
  };
}

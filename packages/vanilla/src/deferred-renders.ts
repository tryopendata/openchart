/**
 * Chart work that waits for a drag to end, so nothing moves under the pointer.
 *
 * Four things can wait. A `render` redraws the chart. A `restyle` marks that render as one that
 * keeps the SVG and plays no entrance. A `look` is the appearance the next compile applies. A
 * `highlight` is the source spec of a highlight that a sequence-bound chart takes on its next
 * reflow; other charts commit a highlight to the current spec at once and queue only the render.
 *
 * A look or highlight can also wait without a drag, between being queued and the render that
 * commits it. The accepted appearance belongs to the mount and never enters this queue.
 *
 *   Event                                   render    restyle   look            highlight
 *   render or same-width resize in a drag   queued    -         -               -
 *   restyle in a drag                       queued    queued    -               -
 *   setTheme, publisher sample              -         -         replaced        -
 *   setHighlight                            -         -         edited if any   -
 *   setHighlight, sequence-bound            -         -         edited or made  replaced
 *   release, Escape, pointer cancel         drained   drained   -               -
 *   cancel by the mount (1)                 dropped   dropped   -               -
 *   render or update commits                -         -         cleared         cleared
 *   reflow starts to compile (2)            -         -         cleared         cleared
 *   restyle fails to render                 -         -         cleared         cleared
 *   update or sequence refused              -         -         -               -
 *   destroy                                 dropped   dropped   dropped         dropped
 *
 * (1) An interaction switch, an entrance replay, an accepted update or a new width. The mount
 *     renders right after, and that render applies the look.
 * (2) A reflow takes the look and highlight before it compiles, so one the chart refuses is gone
 *     and a later reflow recovers with the accepted appearance.
 */
import type { ChartInput } from '@opendata-ai/openchart-core';

/** The render a drag held back. */
export interface HeldRender {
  /** Keep the SVG and play no entrance, because a restyle is part of the work. */
  restyle: boolean;
}

/** The deferred work of one mounted chart. Only the methods change the state. */
export interface DeferredRenders<Look> {
  readonly dragging: boolean;
  /** The appearance the next compile applies, when it differs from the accepted one. */
  readonly look?: Look;
  /** The source spec the next reflow of a sequence-bound chart compiles. */
  readonly highlight?: ChartInput;
  /** Hold renders from here on. `width` is the chart width the gesture's geometry belongs to. */
  startDrag(width: number): void;
  /** End the drag and hand back the render it held, if any. */
  endDrag(): HeldRender | undefined;
  /** Forget held renders because the caller is about to cancel the drag and render itself. */
  dropRenders(): void;
  /** During a drag, hold a render and return true. A reflow to another `width` is not held. */
  holdRender(width?: number): boolean;
  /** Mark the render a drag is about to hold as a restyle. */
  markRestyle(): void;
  /** Replace the queued look and, when given, the queued highlight. */
  queueLook(look: Look, highlight?: ChartInput): void;
  /** Clear the look and highlight: a compile took them, or they were refused. */
  clearLook(): void;
  /** Drop everything. The mount refuses new work once it is destroyed. */
  destroy(): void;
}

/** Create the queue for one chart mount. */
export function createDeferredRenders<Look>(): DeferredRenders<Look> {
  let gestureWidth = 0;
  let render = false;
  let restyle = false;

  function dropRenders() {
    render = restyle = false;
  }
  function clearLook() {
    state.look = state.highlight = undefined;
  }
  function endDrag() {
    const held = render ? { restyle } : undefined;
    state.dragging = false;
    dropRenders();
    return held;
  }
  const state: { -readonly [Key in keyof DeferredRenders<Look>]: DeferredRenders<Look>[Key] } = {
    dragging: false,
    startDrag(width) {
      state.dragging = true;
      gestureWidth = width;
    },
    endDrag,
    dropRenders,
    holdRender(width = gestureWidth) {
      const held = state.dragging && width === gestureWidth;
      render ||= held;
      return held;
    },
    markRestyle() {
      restyle = state.dragging;
    },
    queueLook(look, highlight = state.highlight) {
      state.look = look;
      state.highlight = highlight;
    },
    clearLook,
    destroy() {
      endDrag();
      clearLook();
    },
  };
  return state;
}

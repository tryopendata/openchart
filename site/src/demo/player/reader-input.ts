/**
 * The reader's takeover input: the first trusted pointerdown, click or keydown inside an
 * island, apart from its demo controls and the start of a touch scroll. It sits in its
 * own module, with no imports, so islands outside the lazily loaded player can share the
 * rule without pulling the controller into the page's first JavaScript.
 */

/** Marks the demo's own controls, whose presses never count as takeover. */
export const CONTROL_ATTRIBUTE = "data-demo-control";

/** Events by which the reader takes over a demo. */
const TAKEOVER_EVENTS = ["pointerdown", "click", "keydown"] as const;

/** Pointers whose press may begin a scroll rather than a press of the island. */
const TOUCHLIKE = new Set(["touch", "pen"]);

/** Watches trusted reader input, excluding demo controls and the start of a touch scroll. */
export function watchReaderInput(root: HTMLElement, onInput: (event: Event) => void): () => void {
  const input = (event: Event) => {
    if (!event.isTrusted) return;
    if (
      event instanceof PointerEvent &&
      event.type === "pointerdown" &&
      TOUCHLIKE.has(event.pointerType)
    )
      return;
    if (event.target instanceof Element && event.target.closest(`[${CONTROL_ATTRIBUTE}]`)) return;
    onInput(event);
  };
  for (const type of TAKEOVER_EVENTS) root.addEventListener(type, input, { capture: true });
  return () => {
    for (const type of TAKEOVER_EVENTS) root.removeEventListener(type, input, { capture: true });
  };
}

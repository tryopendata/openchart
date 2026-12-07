/**
 * Calls an island's takeover callback once for the reader's first input outside its own
 * controls, for an island that runs on its own clock instead of the demo player's. The
 * watcher repeats `watchReaderInput` from src/demo/player/controller.ts: importing the
 * controller here would put the player in the page's non-lazy JavaScript, over its budget.
 */
import { type RefObject, useEffect, useRef } from "react";

const CONTROL_ATTRIBUTE = "data-demo-control";
const TAKEOVER_EVENTS = ["pointerdown", "click", "keydown"] as const;
const TOUCHLIKE = new Set(["touch", "pen"]);

function watchReaderInput(root: HTMLElement, onInput: (event: Event) => void): () => void {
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

export function useFirstInput(
  root: RefObject<HTMLElement | null>,
  onFirstInput: (event: Event) => void,
): void {
  const handled = useRef(false);

  useEffect(() => {
    const element = root.current;
    if (!element || handled.current) return;
    const remove = watchReaderInput(element, (event) => {
      handled.current = true;
      remove();
      onFirstInput(event);
    });
    return remove;
  }, [root, onFirstInput]);
}

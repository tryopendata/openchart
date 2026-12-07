/**
 * Calls an island's takeover callback once for the reader's first input outside its own
 * controls, for an island that runs on its own clock instead of the demo player's. It
 * imports the input rule alone: the controller would put the player in the page's
 * non-lazy JavaScript, over its budget.
 */
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { watchReaderInput } from "../../demo/player/reader-input";

export function useFirstInput(
  root: RefObject<HTMLElement | null>,
  onFirstInput: (event: Event) => void,
): void {
  const handled = useRef(false);
  const callback = useRef(onFirstInput);
  useLayoutEffect(() => {
    callback.current = onFirstInput;
  });

  useEffect(() => {
    const element = root.current;
    if (!element || handled.current) return;
    const remove = watchReaderInput(element, (event) => {
      handled.current = true;
      remove();
      callback.current(event);
    });
    return remove;
  }, [root]);
}
